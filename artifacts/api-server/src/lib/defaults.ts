import { randomUUID } from "node:crypto";
import { rows, setTenant, type Tx } from "./store";

export async function createWorkspaceData(tx: Tx, userId: string, name: string, demo = false) {
  const id = randomUUID();
  await setTenant(tx,id);
  await tx.query("INSERT INTO dealflow.workspaces(id,name,demo,expires_at) VALUES($1,$2,$3,CASE WHEN $3 THEN now()+interval '12 hours' ELSE NULL END)",[id,name,demo]);
  await tx.query("INSERT INTO dealflow.members(id,workspace_id,role) VALUES($1,$2,'admin')",[userId,id]);
  const defaults = [
    ["Lead","#8c92a4","open"],["Qualified","#6d8ef5","open"],["Proposal","#a287e5","open"],
    ["Negotiation","#e5ab59","open"],["Won","#65a68b","won"],["Lost","#d87878","lost"],
  ];
  for (let i=0;i<defaults.length;i++) {
    const d=defaults[i]!;
    await tx.query("INSERT INTO dealflow.stages(workspace_id,name,color,position,type) VALUES($1,$2,$3,$4,$5)",[id,d[0],d[1],i,d[2]]);
  }
  if (demo) await seedDemo(tx,id,userId);
  return id;
}
async function seedDemo(tx: Tx, wid: string, userId: string) {
  const stageRows = await rows(tx,"SELECT id,name FROM dealflow.stages WHERE workspace_id=$1 ORDER BY position",[wid]);
  const stageMap = new Map(stageRows.map(s => [s.name,s.id]));
  const sample = [
    ["Northstar","Technology","northstar.example","Alex Morgan","Head of Operations"],
    ["Acme Studio","Design","acme.example","Jordan Lee","Founder"],
    ["Layers","Software","layers.example","Sam Taylor","VP of Product"],
    ["Sisyphus","Consulting","sisyphus.example","Casey Park","Sales Director"],
    ["Catalog","Retail","catalog.example","Riley Chen","Managing Director"],
    ["Quotient","Finance","quotient.example","Drew Wilson","Operations Lead"],
  ];
  const links: {company:string;contact:string}[] = [];
  for (const c of sample) {
    const company = randomUUID(), contact = randomUUID();
    await tx.query("INSERT INTO dealflow.records(id,workspace_id,kind,name,website,industry,notes) VALUES($1,$2,'companies',$3,$4,$5,'Fictional sample company for your private demo.')",[company,wid,c[0],`https://${c[2]}`,c[1]]);
    await tx.query("INSERT INTO dealflow.records(id,workspace_id,kind,name,email,job_title,company_id) VALUES($1,$2,'contacts',$3,$4,$5,$6)",[contact,wid,c[3],`${c[3]!.split(" ")[0]!.toLowerCase()}@${c[2]}`,c[4],company]);
    links.push({company,contact});
  }
  const deals: [string,number,string,number][] = [
    ["Enterprise platform rollout",48000,"Negotiation",0],["Brand strategy partnership",18500,"Proposal",1],
    ["Annual team subscription",24000,"Qualified",2],["Sales enablement program",32000,"Lead",3],
    ["Multi-location expansion",56000,"Proposal",4],["Financial reporting suite",36500,"Negotiation",5],
    ["Growth plan upgrade",12800,"Lead",2],["Workspace transformation",22000,"Qualified",0],
    ["Website experience redesign",28000,"Won",1],["Data integration project",15000,"Lost",5],
    ["Customer success platform",19500,"Lead",4],["Regional team onboarding",8400,"Won",3],
  ];
  for (let i=0;i<deals.length;i++) {
    const [title,value,stage,index]=deals[i]!, link=links[index]!;
    await tx.query(`INSERT INTO dealflow.records(workspace_id,kind,title,value,stage_id,owner_id,company_id,contact_id,expected_close_date,position,closed_at)
      VALUES($1,'deals',$2,$3,$4,$5,$6,$7,current_date+($8::int),$9,CASE WHEN $10 THEN now() ELSE NULL END)`,
      [wid,title,value,stageMap.get(stage),userId,link.company,link.contact,7+i*2,(i+1)*1024,stage==="Won"||stage==="Lost"]);
  }
  await tx.query("INSERT INTO dealflow.audit(workspace_id,actor_id,action) VALUES($1,$2,'Demo workspace created')",[wid,userId]);
}
