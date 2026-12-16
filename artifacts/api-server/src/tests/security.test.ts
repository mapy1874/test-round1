import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import request, { type Response } from "supertest";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import app from "../app";
import { hashPassword, issueToken } from "../routes/auth";
import { createWorkspaceData } from "../lib/defaults";
import { transaction, rows, setTenant, digest, randomToken, type Tx } from "../lib/store";
import { csvCell } from "../routes/settings";

const password="Test-only-long-password!42";
const prefix=randomUUID();
type Client={cookie:string;csrf:string;ip:string;id:string;email:string;workspaceId:string};
let a:Client,b:Client,member:Client,second:Client;
let companyA:string,companyB:string,contactB:string,dealA:string,dealB:string,stageA:string,stageB:string;
let inviteB:string;
const userIds:string[]=[];
const workspaceIds:string[]=[];
const testIps:string[]=[];
const hashed=hashPassword(password);
const hit=(c:Client,method:"get"|"post"|"patch"|"put"|"delete",path:string,body?:unknown)=>
  request(app)[method](`/api${path}`).set("Cookie",c.cookie).set("x-csrf-token",c.csrf).set("x-forwarded-for",c.ip).send(body as object | undefined);
const status=(res:Response,expected:number)=>assert.equal(res.status,expected,JSON.stringify(res.body));

async function login(id:string,email:string,workspaceId:string):Promise<Client> {
  const ip=`198.18.0.${testIps.length+1}`;testIps.push(ip);
  const first=await request(app).get("/api/auth/session").set("x-forwarded-for",ip);
  status(first,200);
  const cookie=first.headers["set-cookie"]?.[0]?.split(";")[0]??"";
  const signed=await request(app).post("/api/auth/login").set("Cookie",cookie).set("x-csrf-token",first.body.csrfToken).set("x-forwarded-for",ip).send({email,password});
  status(signed,200);
  const signedCookie=signed.headers["set-cookie"]?.[0]?.split(";")[0]??"";
  const session=await request(app).get("/api/auth/session").set("Cookie",signedCookie).set("x-forwarded-for",ip);
  status(session,200);
  return {cookie:signedCookie,csrf:session.body.csrfToken,ip,id,email,workspaceId};
}
async function insertUser(tx:Tx,tag:string) {
  const id=randomUUID(),email=`${tag}-${prefix}@example.invalid`;
  userIds.push(id);
  await tx.query("INSERT INTO dealflow.users(id,email,password_hash,verified) VALUES($1,$2,$3,true)",[id,email,await hashed]);
  return {id,email};
}
before(async()=>{
  const fixtures=await transaction(async tx=>{
    const ua=await insertUser(tx,"admin-a"),ub=await insertUser(tx,"admin-b"),um=await insertUser(tx,"member-a"),us=await insertUser(tx,"second-admin");
    const wa=await createWorkspaceData(tx,ua.id,`Test A ${prefix}`);workspaceIds.push(wa);
    const wb=await createWorkspaceData(tx,ub.id,`Test B ${prefix}`);workspaceIds.push(wb);
    await setTenant(tx,wa);
    await tx.query("INSERT INTO dealflow.members(id,workspace_id,role) VALUES($1,$2,'member'),($3,$2,'admin')",[um.id,wa,us.id]);
    return {ua,ub,um,us,wa,wb};
  });
  a=await login(fixtures.ua.id,fixtures.ua.email,fixtures.wa);
  b=await login(fixtures.ub.id,fixtures.ub.email,fixtures.wb);
  member=await login(fixtures.um.id,fixtures.um.email,fixtures.wa);
  second=await login(fixtures.us.id,fixtures.us.email,fixtures.wa);
  const ca=await hit(a,"post","/records/companies",{name:`A-company-${prefix}`,industry:"Technology",notes:"Workspace A private"});
  status(ca,200);companyA=ca.body.id;
  const cb=await hit(b,"post","/records/companies",{name:`B-company-${prefix}`,industry:"Finance",notes:"Workspace B private"});
  status(cb,200);companyB=cb.body.id;
  const contact=await hit(b,"post","/records/contacts",{name:`B-contact-${prefix}`,companyId:companyB,email:"private@example.invalid"});
  status(contact,200);contactB=contact.body.id;
  const pa=await hit(a,"get","/pipeline"),pb=await hit(b,"get","/pipeline");
  status(pa,200);status(pb,200);stageA=pa.body.stages[0].id;stageB=pb.body.stages[0].id;
  const da=await hit(a,"post","/records/deals",{title:`A-deal-${prefix}`,value:12300,stageId:stageA,companyId:companyA,ownerId:a.id});
  const db=await hit(b,"post","/records/deals",{title:`B-deal-${prefix}`,value:99900,stageId:stageB,companyId:companyB,contactId:contactB,ownerId:b.id});
  status(da,200);status(db,200);dealA=da.body.id;dealB=db.body.id;
  inviteB=randomUUID();
  await transaction(async tx=>{
    await setTenant(tx,b.workspaceId);
    await tx.query("INSERT INTO dealflow.invitations(id,workspace_id,email,role,token_hash,expires_at) VALUES($1,$2,$3,'member',$4,now()+interval '7 days')",[inviteB,b.workspaceId,`foreign-${prefix}@example.invalid`,digest(randomToken())]);
  });
});
after(async()=>{
  // Only fixtures created by this run are deleted. No live CRM rows are touched.
  await pool.query("DELETE FROM dealflow.workspaces WHERE id=ANY($1::uuid[])",[workspaceIds]);
  await pool.query("DELETE FROM dealflow.users WHERE id=ANY($1::uuid[])",[userIds]);
  await pool.end();
});

test("anonymous reads and mutations cannot access CRM or admin endpoints",async()=>{
  for(const path of ["/dashboard","/pipeline","/team","/activity","/export","/records/companies",`/records/deals/${dealA}`]) {
    const result=await request(app).get(`/api${path}`);
    status(result,401);
  }
});
test("secure session cookies and CSRF checks are enforced before writes",async()=>{
  const response=await request(app).get("/api/auth/session");
  const cookies=response.headers["set-cookie"]?.[0]??"";
  assert.match(cookies,/HttpOnly/);assert.match(cookies,/Secure/);assert.match(cookies,/SameSite=Lax/);
  const result=await request(app).post("/api/records/companies").set("Cookie",a.cookie).send({name:"No CSRF"});
  status(result,403);
  const mismatch=await request(app).post("/api/records/companies").set("Cookie",a.cookie).set("x-csrf-token",b.csrf).send({name:"Wrong CSRF"});
  status(mismatch,403);
});
test("company, contact and deal ID endpoints cannot read, edit or delete a foreign record",async()=>{
  for(const [kind,id] of [["companies",companyB],["contacts",contactB],["deals",dealB]]) {
    status(await hit(a,"get",`/records/${kind}/${id}`),404);
    status(await hit(a,"patch",`/records/${kind}/${id}`,kind==="deals"?{title:"Attack",version:1}:{name:"Attack",version:1}),404);
    status(await hit(a,"delete",`/records/${kind}/${id}?version=1`),404);
  }
  status(await hit(a,"post",`/deals/${dealB}/move`,{stageId:stageA,position:10,version:1}),404);
});
test("lists, detail relations, pipeline, dashboard, activity and export are tenant-scoped",async()=>{
  for(const path of ["/records/companies","/records/contacts","/records/deals","/pipeline","/dashboard","/team","/activity",`/records/companies/${companyA}`,"/export"]) {
    const response=await hit(a,"get",path);
    status(response,200);
    const text=response.text;
    assert.ok(!text.includes(companyB)&&!text.includes(dealB)&&!text.includes(contactB)&&!text.includes(b.email),path);
    assert.ok(!text.includes(`B-company-${prefix}`),path);
  }
  const filtered=await hit(a,"get",`/records/deals?companyId=${companyB}`);
  status(filtered,200);assert.equal(filtered.body.total,0);
  const dash=await hit(a,"get","/dashboard");
  assert.equal(dash.body.openValue,12300);
});
test("browser-supplied workspace IDs cannot switch tenant context",async()=>{
  const response=await hit(a,"get",`/records/companies?workspaceId=${b.workspaceId}`);
  status(response,200);assert.equal(response.body.items[0].id,companyA);
  status(await hit(a,"post","/records/companies",{name:"Injected",workspaceId:b.workspaceId}),400);
  const session=await hit(a,"get",`/auth/session?workspaceId=${b.workspaceId}`);
  assert.equal(session.body.workspace.id,a.workspaceId);
});
test("linked company, contact, owner and stage must belong to the session workspace",async()=>{
  const base={title:"Bad link",value:20,stageId:stageA,ownerId:a.id};
  for(const patch of [{companyId:companyB},{contactId:contactB},{ownerId:b.id},{stageId:stageB}]) {
    status(await hit(a,"post","/records/deals",{...base,...patch}),400);
    status(await hit(a,"patch",`/records/deals/${dealA}`,{...patch,version:1}),400);
  }
  status(await hit(a,"post","/records/contacts",{name:"Bad contact",companyId:companyB}),400);
  status(await hit(a,"post",`/deals/${dealA}/move`,{stageId:stageB,position:5,version:1}),400);
});
test("members cannot invoke any administrative actions",async()=>{
  const pipeline=await hit(a,"get","/pipeline");
  const calls:[Parameters<typeof hit>[1],string,unknown?][]=[
    ["post","/invitations",{email:"other@example.invalid",role:"admin"}],
    ["delete",`/invitations/${inviteB}`],
    ["patch",`/team/${a.id}`,{role:"member"}],
    ["delete",`/team/${a.id}`],
    ["put","/stages",{stages:pipeline.body.stages}],
    ["get","/export"],
    ["delete","/workspace",{confirmation:`Test A ${prefix}`}],
  ];
  for(const [method,path,body] of calls) status(await hit(member,method,path,body),403);
  const team=await hit(member,"get","/team");assert.deepEqual(team.body.invitations,[]);
});
test("admins cannot mutate another workspace's members, invitations or stages",async()=>{
  status(await hit(a,"patch",`/team/${b.id}`,{role:"member"}),404);
  status(await hit(a,"delete",`/team/${b.id}`),404);
  status(await hit(a,"delete",`/invitations/${inviteB}`),404);
  const foreignStages=await hit(b,"get","/pipeline");
  const result=await hit(a,"put","/stages",{stages:foreignStages.body.stages});
  assert.ok([400,409].includes(result.status));
  const after=await hit(b,"get","/pipeline");
  assert.deepEqual(after.body.stages,foreignStages.body.stages);
  status(await hit(a,"delete","/workspace",{confirmation:`Test B ${prefix}`,password}),400);
});
test("RLS also prevents unscoped SQL reads and cross-workspace writes",async()=>{
  await transaction(async tx=>{
    await setTenant(tx,a.workspaceId);
    const [runtime]=await rows(tx,"SELECT current_user AS name");
    assert.equal(runtime?.name,"dealflow_runtime");
    for(const table of ["workspaces","members","records","stages","invitations","audit"]) {
      const result=await rows(tx,`SELECT * FROM dealflow.${table}`);
      assert.ok(result.every(r=>table==="workspaces"?r.id===a.workspaceId:r.workspace_id===a.workspaceId),table);
    }
    const changed=await rows(tx,"UPDATE dealflow.records SET title='Wrong' WHERE id=$1 RETURNING id",[dealB]);
    assert.equal(changed.length,0);
  });
  await assert.rejects(transaction(async tx=>{
    await setTenant(tx,a.workspaceId);
    await tx.query("INSERT INTO dealflow.records(workspace_id,kind,name) VALUES($1,'companies','Wrong tenant')",[b.workspaceId]);
  }),/row-level security/);
  await assert.rejects(transaction(async tx=>{
    await setTenant(tx,a.workspaceId);
    await tx.query("INSERT INTO dealflow.records(workspace_id,kind,title,company_id) VALUES($1,'deals','Wrong company',$2)",[a.workspaceId,companyB]);
  }),/foreign key/);
});
test("members can perform their ordinary CRM CRUD, search and pagination",async()=>{
  const created=await hit(member,"post","/records/companies",{name:`Searchable ${prefix}`,website:"https://example.invalid",notes:""});
  status(created,200);
  const id=created.body.id;
  const list=await hit(member,"get",`/records/companies?search=Searchable&page=1&limit=1`);
  status(list,200);assert.equal(list.body.total,1);assert.equal(list.body.items[0].id,id);
  const update=await hit(member,"patch",`/records/companies/${id}`,{name:"Renamed",notes:"",version:1});
  status(update,200);assert.equal(update.body.version,2);
  status(await hit(member,"delete",`/records/companies/${id}?version=2`),200);
  status(await hit(member,"get",`/records/companies/${id}`),404);
});
test("optimistic concurrency rejects stale deal edits, moves and deletes",async()=>{
  const first=await hit(a,"patch",`/records/deals/${dealA}`,{title:`Changed A ${prefix}`,version:1});
  status(first,200);assert.equal(first.body.version,2);
  status(await hit(member,"patch",`/records/deals/${dealA}`,{value:1,version:1}),409);
  status(await hit(member,"post",`/deals/${dealA}/move`,{stageId:stageA,position:20,version:1}),409);
  status(await hit(member,"delete",`/records/deals/${dealA}?version=1`),409);
  const final=await hit(a,"get",`/records/deals/${dealA}`);assert.equal(final.body.value,12300);
});
test("moving to Won saves stage/position and updates monthly dashboard figures",async()=>{
  const pipeline=await hit(a,"get","/pipeline"),won=pipeline.body.stages.find((s:any)=>s.type==="won");
  const response=await hit(member,"post",`/deals/${dealA}/move`,{stageId:won.id,position:37.5,version:2});
  status(response,200);assert.equal(response.body.position,37.5);assert.equal(response.body.stageId,won.id);assert.ok(response.body.closedAt);
  const dashboard=await hit(a,"get","/dashboard");
  assert.equal(dashboard.body.openValue,0);assert.equal(dashboard.body.wonThisMonth,1);assert.equal(dashboard.body.wonValueThisMonth,12300);
  assert.equal(dashboard.body.winRate,100);
});
test("last admin cannot be demoted, removed, or delete their account",async()=>{
  status(await hit(a,"patch",`/team/${second.id}`,{role:"member"}),200);
  status(await hit(a,"patch",`/team/${a.id}`,{role:"member"}),409);
  status(await hit(a,"delete",`/team/${a.id}`),409);
  status(await hit(a,"delete","/account",{confirmation:"DELETE",password}),409);
});
test("simultaneous admin demotions cannot leave a workspace without an admin",async()=>{
  status(await hit(a,"patch",`/team/${second.id}`,{role:"admin"}),200);
  const responses=await Promise.all([
    hit(a,"patch",`/team/${second.id}`,{role:"member"}),
    hit(second,"patch",`/team/${a.id}`,{role:"member"}),
  ]);
  assert.equal(responses.filter(r=>r.status===200).length,1);
  const adminCount=await pool.query("SELECT count(*)::integer AS count FROM dealflow.members WHERE workspace_id=$1 AND role='admin'",[a.workspaceId]);
  assert.equal(adminCount.rows[0].count,1);
  // Restore fixture roles using administrative fixture connection only.
  await pool.query("UPDATE dealflow.members SET role='admin' WHERE workspace_id=$1 AND id=ANY($2::uuid[])",[a.workspaceId,[a.id,second.id]]);
});

async function invitation(email:string,options:{status?:string;expired?:boolean}={}) {
  const token=randomToken(),id=randomUUID();
  await transaction(async tx=>{
    await setTenant(tx,a.workspaceId);
    await tx.query("INSERT INTO dealflow.invitations(id,workspace_id,email,role,token_hash,status,expires_at) VALUES($1,$2,$3,'member',$4,$5,now()+($6*interval '1 hour'))",[id,a.workspaceId,email,digest(token),options.status??"pending",options.expired?-1:24*7]);
  });
  return {id,token};
}
async function anonymous() {
  const ip=`198.18.1.${testIps.length+1}`;testIps.push(ip);
  const res=await request(app).get("/api/auth/session").set("x-forwarded-for",ip);status(res,200);
  return {cookie:res.headers["set-cookie"]?.[0]?.split(";")[0]??"",csrf:res.body.csrfToken,ip,id:"",email:"",workspaceId:""};
}
test("expired and revoked invitations and mismatched addresses are rejected",async()=>{
  const email=`invite-expiry-${prefix}@example.invalid`,client=await anonymous();
  for(const opts of [{expired:true},{status:"revoked"}]) {
    const invite=await invitation(email,opts);
    status(await hit(client,"post","/auth/accept-invite",{email,password,token:invite.token,acceptedTerms:true}),400);
  }
  const valid=await invitation(email);
  status(await hit(client,"post","/auth/accept-invite",{email:"wrong@example.invalid",password,token:valid.token,acceptedTerms:true}),400);
});
test("invitation acceptance assigns the invited role and blocks reuse",async()=>{
  const email=`invite-ok-${prefix}@example.invalid`,invite=await invitation(email),client=await anonymous();
  const res=await hit(client,"post","/auth/accept-invite",{email,password,token:invite.token,acceptedTerms:true});
  status(res,200);
  const user=await pool.query("SELECT id FROM dealflow.users WHERE email=$1",[email]);userIds.push(user.rows[0].id);
  const cookie=res.headers["set-cookie"]?.[0]?.split(";")[0]??"";
  const session=await request(app).get("/api/auth/session").set("Cookie",cookie);
  status(session,200);assert.equal(session.body.user.role,"member");assert.equal(session.body.workspace.id,a.workspaceId);
  const other=await anonymous();
  status(await hit(other,"post","/auth/accept-invite",{email,password,token:invite.token,acceptedTerms:true}),400);
});
test("an already signed-in user accepts only their invitation without re-entering an email",async()=>{
  const user=await transaction(tx=>insertUser(tx,"existing-invited"));
  const client=await login(user.id,user.email,""),invite=await invitation(user.email);
  status(await hit(client,"post","/auth/accept-invite",{token:invite.token,acceptedTerms:true}),200);
  const stored=await pool.query("SELECT workspace_id,role FROM dealflow.members WHERE id=$1",[user.id]);
  assert.equal(stored.rows[0].workspace_id,a.workspaceId);assert.equal(stored.rows[0].role,"member");
});
test("verification and password reset tokens expire, are single-use, and reset ends old sessions",async()=>{
  const user=await transaction(async tx=>{
    const u=await insertUser(tx,"verify-reset");
    await tx.query("UPDATE dealflow.users SET verified=false WHERE id=$1",[u.id]);
    const token=await issueToken(tx,u.id,"verify");
    return {...u,token};
  });
  let client=await anonymous();
  const verified=await hit(client,"post","/auth/verify",{token:user.token});status(verified,200);
  client=await anonymous();
  status(await hit(client,"post","/auth/verify",{token:user.token}),400);
  const original=await login(user.id,user.email,"");
  const expired=await transaction(async tx=>{
    const token=await issueToken(tx,user.id,"reset");
    await tx.query("UPDATE dealflow.auth_tokens SET expires_at=now()-interval '1 hour' WHERE user_id=$1",[user.id]);
    return token;
  });
  status(await hit(client,"post","/auth/reset",{token:expired,password:"Replacement-test-password!43"}),400);
  const fresh=await transaction(tx=>issueToken(tx,user.id,"reset"));
  status(await hit(client,"post","/auth/reset",{token:fresh,password:"Replacement-test-password!43"}),200);
  const oldState=await hit(original,"get","/auth/session");assert.equal(oldState.body.authenticated,false);
  const another=await anonymous();
  status(await hit(another,"post","/auth/reset",{token:fresh,password:"Another-test-password!44"}),400);
});
test("failed login attempts are rate-limited without revealing email registration",async()=>{
  const client=await anonymous(),email=`unregistered-${prefix}@example.invalid`;
  const first=await hit(client,"post","/auth/login",{email,password:"incorrect-password"});
  status(first,401);assert.equal(first.body.error,"The email or password is incorrect.");
  for(let i=1;i<15;i++) status(await hit(client,"post","/auth/login",{email,password:"incorrect-password"}),401);
  status(await hit(client,"post","/auth/login",{email,password:"incorrect-password"}),429);
});
test("removing a member revokes all of their active sessions",async()=>{
  status(await hit(a,"delete",`/team/${member.id}`),200);
  const state=await hit(member,"get","/auth/session");status(state,200);assert.equal(state.body.authenticated,false);
  status(await hit(member,"get","/records/companies"),401);
});
test("email operations fail explicitly without a provider and do not create users",async()=>{
  const client=await anonymous(),email=`no-provider-${prefix}@example.invalid`;
  status(await hit(client,"post","/auth/signup",{email,password,acceptedTerms:true}),503);
  status(await hit(client,"post","/auth/forgot",{email}),503);
  status(await hit(a,"post","/invitations",{email,role:"member"}),503);
  assert.equal((await pool.query("SELECT id FROM dealflow.users WHERE email=$1",[email])).rows.length,0);
});
test("CSV escaping prevents spreadsheet formulas and quotes every cell",()=>{
  assert.equal(csvCell('=HYPERLINK("bad")'),`"'=HYPERLINK(""bad"")"`);
  assert.equal(csvCell("  +42"),`"'  +42"`);
  assert.equal(csvCell("Normal, company"),`"Normal, company"`);
});
test("password changes invalidate every session, not just the current browser",async()=>{
  const extra=await login(second.id,second.email,second.workspaceId);
  status(await hit(second,"patch","/account",{currentPassword:password,password:"New-test-only-password!43"}),200);
  for(const client of [second,extra]) {
    const state=await hit(client,"get","/auth/session");status(state,200);assert.equal(state.body.authenticated,false);
  }
});
test("workspace deletion requires exact confirmation and removes only that workspace",async()=>{
  status(await hit(b,"delete","/workspace",{confirmation:"wrong",password}),400);
  status(await hit(b,"delete","/workspace",{confirmation:`Test B ${prefix}`,password}),200);
  const result=await pool.query("SELECT id FROM dealflow.records WHERE workspace_id=$1",[b.workspaceId]);assert.equal(result.rows.length,0);
  const retained=await hit(a,"get","/pipeline");status(retained,200);assert.ok(retained.body.deals.some((d:any)=>d.id===dealA));
  const bSession=await hit(b,"get","/auth/session");assert.equal(bSession.body.authenticated,false);
});
