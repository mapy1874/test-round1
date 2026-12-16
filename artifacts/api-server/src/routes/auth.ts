import { Router, type IRouter } from "express";
import { hash, verify, argon2id } from "argon2";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { AuthActionBody, AuthActionParams, CreateWorkspaceBody, GetSessionResponse } from "@workspace/api-zod";
import { endpoint, validate } from "../lib/http";
import { rows, identify, newSession, randomToken, digest, fail, limit, setTenant, audit, type Tx } from "../lib/store";
import { emailAvailable, requireEmail, deliverEmail } from "../lib/mail";
import { createWorkspaceData } from "../lib/defaults";

const router: IRouter = Router();
const passwordSchema = z.string().min(12).max(128);
const emailSchema = z.string().trim().email().max(254).transform(v=>v.toLowerCase());
export const hashPassword = (password: string) => hash(password,{type:argon2id,memoryCost:65536,timeCost:3,parallelism:1});
let dummyHash: Promise<string> | undefined;
async function checkPassword(password: string, stored?: string): Promise<boolean> {
  dummyHash ??= hashPassword(randomToken());
  return verify(stored ?? await dummyHash,password).catch(()=>false);
}
export async function issueToken(tx: Tx, userId: string, purpose: "verify"|"reset") {
  const token = randomToken();
  await tx.query("DELETE FROM dealflow.auth_tokens WHERE user_id=$1 AND purpose=$2",[userId,purpose]);
  await tx.query("INSERT INTO dealflow.auth_tokens(hash,user_id,purpose,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",[digest(token),userId,purpose]);
  return token;
}
router.get("/auth/session", endpoint(async(tx,_req,_res,_identity,state)=>{
  const base = { authenticated:false, csrfToken:state.csrf,emailAvailable,demoAvailable:process.env.NODE_ENV!=="production" };
  if (!state.userId) return GetSessionResponse.parse(base);
  const me = await identify(tx,state,false);
  const [workspace] = me.workspaceId ? await rows(tx,"SELECT id,name FROM dealflow.workspaces WHERE id=$1",[me.workspaceId]) : [];
  return GetSessionResponse.parse({...base,authenticated:true,verified:me.verified,demo:me.demo,user:{id:me.userId,email:me.email,name:me.demo?"Demo user":me.email.split("@")[0],role:me.role},...(workspace?{workspace}:{})});
},{public:true}));

router.post("/auth/:action", endpoint(async(tx,req,res,_identity,state)=>{
  const {action}=validate(AuthActionParams,req.params);
  const input=validate(AuthActionBody,req.body);
  if (!await limit(tx,`auth:${action}:${req.ip}`,action==="login"?30:10)) {
    res.status(429); return {error:"Too many attempts. Please try again later."};
  }
  if (action==="logout") {
    await newSession(tx,res,null,state.hash);
    return {message:"Signed out."};
  }
  if (action==="demo") {
    if (process.env.NODE_ENV==="production") fail(404,"Not found.");
    const id=randomUUID();
    await tx.query("INSERT INTO dealflow.users(id,email,password_hash,verified,demo) VALUES($1,$2,$3,true,true)",[id,`${id}@demo.invalid`,await hashPassword(randomToken())]);
    await tx.query("SELECT set_config('app.user_id',$1,true)",[id]);
    await createWorkspaceData(tx,id,"Acme Sales",true);
    await newSession(tx,res,id,state.hash);
    return {message:"Your private demo is ready."};
  }
  if (action==="signup") {
    requireEmail();
    const email=validate(emailSchema,input.email), password=validate(passwordSchema,input.password);
    if (!input.acceptedTerms) fail(400,"Please accept the terms and privacy policy.");
    const passwordHash=await hashPassword(password);
    const found=await rows(tx,"SELECT id FROM dealflow.users WHERE email=$1",[email]);
    if (!found.length) {
      const id=randomUUID();
      await tx.query("INSERT INTO dealflow.users(id,email,password_hash) VALUES($1,$2,$3)",[id,email,passwordHash]);
      await deliverEmail(email,"verify",await issueToken(tx,id,"verify"));
      await newSession(tx,res,id,state.hash);
    }
    return {message:"If this address can be used, a verification email will arrive shortly."};
  }
  if (action==="login") {
    const email=validate(emailSchema,input.email),password=validate(z.string().min(1).max(128),input.password);
    if (!await limit(tx,`login-email:${email}`,15)) {res.status(429);return {error:"Too many attempts. Please try again later."};}
    const [user]=await rows(tx,"SELECT id,password_hash,demo FROM dealflow.users WHERE email=$1",[email]);
    const valid=await checkPassword(password,user?.password_hash);
    if (!user || user.demo || !valid) {res.status(401); return {error:"The email or password is incorrect."};}
    await newSession(tx,res,user.id,state.hash);
    const identity=await identify(tx,{...state,userId:user.id},false);
    await audit(tx,identity,"Signed in");
    return {message:"Welcome back."};
  }
  if (action==="forgot" || action==="resend") {
    requireEmail();
    const [signedIn]=state.userId?await rows(tx,"SELECT email FROM dealflow.users WHERE id=$1",[state.userId]):[];
    const email=validate(emailSchema,input.email??signedIn?.email);
    const [user]=await rows(tx,"SELECT id,verified,demo FROM dealflow.users WHERE email=$1",[email]);
    if (user && !user.demo && (action!=="resend" || !user.verified)) {
      const purpose=action==="forgot"?"reset":"verify";
      await deliverEmail(email,purpose,await issueToken(tx,user.id,purpose));
    }
    return {message:"If the address is eligible, an email will arrive shortly."};
  }
  if (action==="verify" || action==="reset") {
    const token=validate(z.string().min(32).max(100),input.token),purpose=action==="verify"?"verify":"reset";
    const [found]=await rows(tx,"SELECT user_id FROM dealflow.auth_tokens WHERE hash=$1 AND purpose=$2 AND expires_at>now() FOR UPDATE",[digest(token),purpose]);
    if (!found) fail(400,"This link is invalid or expired. Please request a new one.");
    if (action==="verify") {
      await tx.query("UPDATE dealflow.users SET verified=true WHERE id=$1",[found.user_id]);
      await newSession(tx,res,found.user_id,state.hash);
    } else {
      const password=validate(passwordSchema,input.password);
      await tx.query("UPDATE dealflow.users SET password_hash=$1 WHERE id=$2",[await hashPassword(password),found.user_id]);
      await tx.query("DELETE FROM dealflow.sessions WHERE user_id=$1",[found.user_id]);
      await newSession(tx,res,null,state.hash);
    }
    await tx.query("DELETE FROM dealflow.auth_tokens WHERE user_id=$1",[found.user_id]);
    return {message:action==="verify"?"Email verified. Name your workspace.":"Password reset. Please sign in again."};
  }
  if (action==="accept-invite") {
    const [signedIn]=state.userId?await rows(tx,"SELECT email FROM dealflow.users WHERE id=$1",[state.userId]):[];
    const token=validate(z.string().min(32).max(100),input.token),email=validate(emailSchema,input.email??signedIn?.email);
    await tx.query("SELECT set_config('app.invite_hash',$1,true)",[digest(token)]);
    const [invite]=await rows(tx,"SELECT * FROM dealflow.invitations WHERE token_hash=$1 FOR UPDATE",[digest(token)]);
    if (!invite || invite.status!=="pending" || new Date(invite.expires_at)<=new Date() || invite.email!==email) fail(400,"This invitation is invalid, expired, or belongs to another address.");
    await setTenant(tx,invite.workspace_id);
    // Workspace lock makes joining atomic with workspace/member administration.
    const workspace=await rows(tx,"SELECT id FROM dealflow.workspaces WHERE id=$1 FOR UPDATE",[invite.workspace_id]);
    if (!workspace.length) fail(400,"This invitation is no longer available.");
    let [user]=await rows(tx,"SELECT id FROM dealflow.users WHERE email=$1",[email]);
    if (user) {
      if (state.userId!==user.id) fail(400,"Sign in with the invited email first, then reopen this invitation.");
      await tx.query("SELECT set_config('app.user_id',$1,true)",[user.id]);
      const existing=await rows(tx,"SELECT id FROM dealflow.members WHERE id=$1",[user.id]);
      if (existing.length) fail(409,"You already belong to a workspace.");
    } else {
      const password=validate(passwordSchema,input.password);
      if (!input.acceptedTerms) fail(400,"Please accept the terms and privacy policy.");
      const id=randomUUID();
      await tx.query("INSERT INTO dealflow.users(id,email,password_hash,verified) VALUES($1,$2,$3,true)",[id,email,await hashPassword(password)]);
      user={id};
    }
    await tx.query("INSERT INTO dealflow.members(id,workspace_id,role) VALUES($1,$2,$3)",[user.id,invite.workspace_id,invite.role]);
    await tx.query("UPDATE dealflow.invitations SET status='used' WHERE id=$1 AND workspace_id=$2",[invite.id,invite.workspace_id]);
    await tx.query("DELETE FROM dealflow.sessions WHERE user_id=$1",[user.id]);
    await newSession(tx,res,user.id,state.hash);
    await audit(tx,{userId:user.id,workspaceId:invite.workspace_id,role:invite.role,email,verified:true,demo:false},"Invitation accepted");
    return {message:"You joined the workspace."};
  }
  fail(404,"Not found.");
},{public:true}));

router.post("/workspace",endpoint(async(tx,req,_res,me)=>{
  if (!me.verified) fail(403,"Verify your email first.");
  if(me.workspaceId) fail(409,"You already belong to a workspace.");
  const {name}=validate(CreateWorkspaceBody,req.body);
  const cleanName=validate(z.string().trim().min(1).max(100),name);
  // Account lock prevents concurrent onboarding creating two workspaces.
  await tx.query("SELECT id FROM dealflow.users WHERE id=$1 FOR UPDATE",[me.userId]);
  if ((await rows(tx,"SELECT id FROM dealflow.members WHERE id=$1",[me.userId])).length) fail(409,"You already belong to a workspace.");
  const id=await createWorkspaceData(tx,me.userId,cleanName);
  await audit(tx,{...me,workspaceId:id,role:"admin"},"Workspace created");
  return {message:"Your workspace is ready."};
},{noWorkspace:true}));
export default router;
