import { Router, type IRouter } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { verify } from "argon2";
import { ChangeRoleBody, InviteMemberBody, SaveStagesBody, DeleteWorkspaceBody, DeleteAccountBody, ChangePasswordBody } from "@workspace/api-zod";
import { endpoint, validate } from "../lib/http";
import { rows, admin, fail, lockWorkspace, audit, limit, randomToken, digest, newSession, type Tx, type Identity } from "../lib/store";
import { idSchema, recordSelect, serializeRecord } from "../lib/records";
import { requireEmail, deliverEmail } from "../lib/mail";
import { hashPassword } from "./auth";
const router:IRouter=Router();

async function protectLastAdmin(tx:Tx,me:Identity,id:string) {
  const [member]=await rows(tx,"SELECT id,role FROM dealflow.members WHERE workspace_id=$1 AND id=$2 FOR UPDATE",[me.workspaceId,id]);
  if(!member) fail(404,"Member not found.");
  if(member.role==="admin") {
    const admins=await rows(tx,"SELECT id FROM dealflow.members WHERE workspace_id=$1 AND role='admin'",[me.workspaceId]);
    if(admins.length<=1) fail(409,"Every workspace needs at least one admin. Assign another admin first.");
  }
}
async function passwordConfirmation(tx:Tx,me:Identity,password:unknown) {
  if(me.demo) return;
  const candidate=validate(z.string().min(1).max(128),password);
  const [user]=await rows(tx,"SELECT password_hash FROM dealflow.users WHERE id=$1",[me.userId]);
  if(!user||!await verify(user.password_hash,candidate)) fail(400,"The current password is incorrect.");
}
router.get("/team",endpoint(async(tx,_req,_res,me)=>{
  const members=await rows(tx,`SELECT m.id,u.email,m.role,CASE WHEN u.demo THEN 'Demo user' ELSE split_part(u.email,'@',1) END AS name
    FROM dealflow.members m JOIN dealflow.users u ON u.id=m.id WHERE m.workspace_id=$1 ORDER BY m.role,u.email`,[me.workspaceId]);
  const invites=me.role==="admin"?await rows(tx,"SELECT id,email,role,status,expires_at FROM dealflow.invitations WHERE workspace_id=$1 ORDER BY expires_at DESC",[me.workspaceId]):[];
  return {members,invitations:invites.map(i=>({id:i.id,email:i.email,role:i.role,status:i.status==="pending"&&new Date(i.expires_at)<new Date()?"expired":i.status,expiresAt:i.expires_at.toISOString()}))};
}));
router.patch("/team/:id",endpoint(async(tx,req,_res,me)=>{
  admin(me);const id=validate(idSchema,req.params.id),{role}=validate(ChangeRoleBody,req.body);
  await lockWorkspace(tx,me);
  if(role!=="admin") await protectLastAdmin(tx,me,id);
  const changed=await rows(tx,"UPDATE dealflow.members SET role=$1 WHERE workspace_id=$2 AND id=$3 RETURNING id",[role,me.workspaceId,id]);
  if(!changed.length) fail(404,"Member not found.");
  await audit(tx,me,"Member role changed");
  return {message:"Role updated."};
}));
router.delete("/team/:id",endpoint(async(tx,req,_res,me)=>{
  admin(me);const id=validate(idSchema,req.params.id);
  await lockWorkspace(tx,me);await protectLastAdmin(tx,me,id);
  await tx.query("UPDATE dealflow.records SET owner_id=NULL,version=version+1,updated_at=now() WHERE workspace_id=$1 AND owner_id=$2",[me.workspaceId,id]);
  await tx.query("DELETE FROM dealflow.sessions WHERE user_id=$1",[id]);
  await tx.query("DELETE FROM dealflow.auth_tokens WHERE user_id=$1",[id]);
  await tx.query("DELETE FROM dealflow.members WHERE workspace_id=$1 AND id=$2",[me.workspaceId,id]);
  await audit(tx,me,"Member removed");
  return {message:"Member removed and their sessions ended."};
}));
router.post("/invitations",endpoint(async(tx,req,res,me)=>{
  admin(me);
  if(!await limit(tx,`invites:${me.workspaceId}`,20,60)) {res.status(429);return {error:"Invitation limit reached. Try again later."};}
  requireEmail();
  const input=validate(InviteMemberBody,req.body),email=validate(z.email().max(254).transform(e=>e.toLowerCase()),input.email.trim());
  const token=randomToken();
  await lockWorkspace(tx,me);
  await tx.query("UPDATE dealflow.invitations SET status='revoked' WHERE workspace_id=$1 AND email=$2 AND status='pending'",[me.workspaceId,email]);
  await tx.query("INSERT INTO dealflow.invitations(workspace_id,email,role,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '7 days')",[me.workspaceId,email,input.role,digest(token)]);
  await deliverEmail(email,"invite",token);
  await audit(tx,me,"Invitation sent");
  return {message:"If eligible, this address will receive an invitation."};
}));
router.delete("/invitations/:id",endpoint(async(tx,req,_res,me)=>{
  admin(me);const id=validate(idSchema,req.params.id);
  const changed=await rows(tx,"UPDATE dealflow.invitations SET status='revoked' WHERE workspace_id=$1 AND id=$2 AND status='pending' RETURNING id",[me.workspaceId,id]);
  if(!changed.length) fail(404,"Pending invitation not found.");
  await audit(tx,me,"Invitation revoked");
  return {message:"Invitation revoked."};
}));
router.put("/stages",endpoint(async(tx,req,_res,me)=>{
  admin(me);const {stages}=validate(SaveStagesBody,req.body);
  if(stages.length<3||stages.length>20) fail(400,"Keep between 3 and 20 pipeline stages.");
  const ids=new Set<string>(),names=new Set<string>();
  for(const stage of stages) {
    validate(idSchema,stage.id);validate(z.string().trim().min(1).max(60),stage.name);
    if(!/^#[0-9a-f]{6}$/i.test(stage.color)) fail(400,"Use a six-digit hex stage color.");
    if(ids.has(stage.id)||names.has(stage.name.trim().toLowerCase())) fail(400,"Stage names and IDs must be unique.");
    ids.add(stage.id);names.add(stage.name.trim().toLowerCase());
  }
  if(stages.filter(s=>s.type==="won").length!==1||stages.filter(s=>s.type==="lost").length!==1||!stages.some(s=>s.type==="open")) fail(400,"Keep one Won stage, one Lost stage, and at least one open stage.");
  await lockWorkspace(tx,me);
  const previous=await rows(tx,"SELECT id,type FROM dealflow.stages WHERE workspace_id=$1 FOR UPDATE",[me.workspaceId]);
  for(const old of previous) {
    const replacement=stages.find(s=>s.id===old.id);
    if(replacement&&replacement.type!==old.type) fail(400,"An existing stage's open, won, or lost type cannot change.");
    if(!replacement) {
      if(old.type!=="open") fail(400,"Won and Lost stages cannot be deleted.");
      if((await rows(tx,"SELECT id FROM dealflow.records WHERE workspace_id=$1 AND stage_id=$2 LIMIT 1",[me.workspaceId,old.id])).length) fail(409,"Move all deals out of a stage before deleting it.");
      await tx.query("DELETE FROM dealflow.stages WHERE workspace_id=$1 AND id=$2",[me.workspaceId,old.id]);
    }
  }
  for(let i=0;i<stages.length;i++) {
    const s=stages[i]!;
    if(previous.some(p=>p.id===s.id)) await tx.query("UPDATE dealflow.stages SET name=$1,color=$2,position=$3 WHERE workspace_id=$4 AND id=$5",[s.name.trim(),s.color,i,me.workspaceId,s.id]);
    else await tx.query("INSERT INTO dealflow.stages(id,workspace_id,name,color,position,type) VALUES($1,$2,$3,$4,$5,$6)",[s.id,me.workspaceId,s.name.trim(),s.color,i,s.type]);
  }
  await audit(tx,me,"Pipeline stages updated");
  return {message:"Pipeline stages saved."};
}));
export function csvCell(value:unknown) {
  let text=value===null||value===undefined?"":String(value);
  // Formula injection defense for spreadsheet applications, including whitespace.
  if(/^[\s]*[=+\-@\t\r\n]/.test(text)) text="'"+text;
  return `"${text.replace(/"/g,'""')}"`;
}
router.get("/export",endpoint(async(tx,_req,res,me)=>{
  admin(me);
  const records=(await rows(tx,`${recordSelect} WHERE r.workspace_id=$1 ORDER BY r.kind,r.created_at`,[me.workspaceId])).map(serializeRecord);
  const columns=["recordType","id","name","title","website","industry","notes","email","phone","jobTitle","companyId","contactId","ownerId","stageId","value","expectedCloseDate","createdAt","role","status","expiresAt","action"];
  const extra:Record<string,unknown>[]=[];
  const stages=await rows(tx,"SELECT id,name,type,position FROM dealflow.stages WHERE workspace_id=$1 ORDER BY position",[me.workspaceId]);
  stages.forEach(s=>extra.push({recordType:"stage",id:s.id,name:s.name,status:s.type}));
  const members=await rows(tx,"SELECT m.id,u.email,m.role FROM dealflow.members m JOIN dealflow.users u ON m.id=u.id WHERE m.workspace_id=$1",[me.workspaceId]);
  members.forEach(m=>extra.push({recordType:"member",...m}));
  const invitations=await rows(tx,"SELECT id,email,role,status,expires_at FROM dealflow.invitations WHERE workspace_id=$1",[me.workspaceId]);
  invitations.forEach(i=>extra.push({recordType:"invitation",id:i.id,email:i.email,role:i.role,status:i.status,expiresAt:i.expires_at.toISOString()}));
  const activity=await rows(tx,"SELECT id,action,created_at FROM dealflow.audit WHERE workspace_id=$1 ORDER BY created_at",[me.workspaceId]);
  activity.forEach(a=>extra.push({recordType:"audit",id:a.id,action:a.action,createdAt:a.created_at.toISOString()}));
  const all:Record<string,unknown>[]=[...records.map(r=>({...r,recordType:r.kind})),...extra];
  const csv=[columns.join(","),...all.map(r=>columns.map(c=>csvCell(r[c])).join(","))].join("\r\n");
  await audit(tx,me,"Workspace data exported");
  res.type("text/csv").setHeader("Content-Disposition",'attachment; filename="dealflow-export.csv"');
  return csv;
}));
router.patch("/account",endpoint(async(tx,req,res,me,state)=>{
  const input=validate(ChangePasswordBody,req.body);
  if(me.demo) fail(400,"Demo accounts do not have a password.");
  await passwordConfirmation(tx,me,input.currentPassword);
  const password=validate(z.string().min(12).max(128),input.password);
  await tx.query("UPDATE dealflow.users SET password_hash=$1 WHERE id=$2",[await hashPassword(password),me.userId]);
  await tx.query("DELETE FROM dealflow.sessions WHERE user_id=$1",[me.userId]);
  await tx.query("DELETE FROM dealflow.auth_tokens WHERE user_id=$1",[me.userId]);
  await audit(tx,me,"Password changed");
  await newSession(tx,res,null,state.hash);
  return {message:"Password changed. All sessions ended. Please sign in again."};
},{noWorkspace:true}));
router.delete("/account",endpoint(async(tx,req,res,me,state)=>{
  const input=validate(DeleteAccountBody,req.body);
  if(input.confirmation!=="DELETE") fail(400,"Type DELETE to confirm account deletion.");
  await passwordConfirmation(tx,me,input.password);
  if(me.workspaceId) {
    await lockWorkspace(tx,me);
    await protectLastAdmin(tx,me,me.userId);
    await tx.query("UPDATE dealflow.records SET owner_id=NULL,version=version+1,updated_at=now() WHERE workspace_id=$1 AND owner_id=$2",[me.workspaceId,me.userId]);
    await audit(tx,me,"Account deleted");
  }
  await tx.query("DELETE FROM dealflow.users WHERE id=$1",[me.userId]);
  await newSession(tx,res,null,state.hash);
  return {message:"Account deleted."};
},{noWorkspace:true}));
router.delete("/workspace",endpoint(async(tx,req,res,me,state)=>{
  admin(me);const input=validate(DeleteWorkspaceBody,req.body);
  await passwordConfirmation(tx,me,input.password);
  await lockWorkspace(tx,me);
  const [workspace]=await rows(tx,"SELECT name FROM dealflow.workspaces WHERE id=$1",[me.workspaceId]);
  if(input.confirmation!==workspace?.name) fail(400,"Type the workspace name exactly to confirm deletion.");
  const memberRows=await rows(tx,"SELECT id FROM dealflow.members WHERE workspace_id=$1",[me.workspaceId]);
  const ids=memberRows.map(m=>m.id);
  await audit(tx,me,"Workspace deleted");
  await tx.query("DELETE FROM dealflow.sessions WHERE user_id=ANY($1::uuid[])",[ids]);
  await tx.query("DELETE FROM dealflow.auth_tokens WHERE user_id=ANY($1::uuid[])",[ids]);
  // Deleting the parent cascades all tenant records, memberships and audit data.
  await tx.query("DELETE FROM dealflow.workspaces WHERE id=$1",[me.workspaceId]);
  await newSession(tx,res,null,state.hash);
  return {message:"Workspace permanently deleted. Team accounts remain but no longer have a workspace."};
}));
export default router;
