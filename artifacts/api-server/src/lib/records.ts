import { z } from "zod";
import { CreateRecordBody } from "@workspace/api-zod";
import { rows, fail, uuidPattern, type Tx, type Identity } from "./store";

export const kindSchema=z.enum(["companies","contacts","deals"]);
export type Kind=z.infer<typeof kindSchema>;
export const idSchema=z.string().regex(uuidPattern);
export const recordSelect=`SELECT r.*,
  c.name AS company_name, p.name AS contact_name,
  CASE WHEN u.demo THEN 'Demo user' ELSE split_part(u.email,'@',1) END AS owner_name
  FROM dealflow.records r
  LEFT JOIN dealflow.records c ON c.id=r.company_id AND c.workspace_id=r.workspace_id AND c.kind='companies'
  LEFT JOIN dealflow.records p ON p.id=r.contact_id AND p.workspace_id=r.workspace_id AND p.kind='contacts'
  LEFT JOIN dealflow.members m ON m.id=r.owner_id AND m.workspace_id=r.workspace_id
  LEFT JOIN dealflow.users u ON u.id=m.id`;
export function serializeRecord(r: Record<string, any>) {
  return {
    id:r.id,kind:r.kind,name:r.name,title:r.title,website:r.website,industry:r.industry,notes:r.notes,
    email:r.email,phone:r.phone,jobTitle:r.job_title,companyId:r.company_id,companyName:r.company_name??null,
    contactId:r.contact_id,contactName:r.contact_name??null,ownerId:r.owner_id,ownerName:r.owner_name??null,
    stageId:r.stage_id,value:Number(r.value),expectedCloseDate:r.expected_close_date
      ? (typeof r.expected_close_date==="string"?r.expected_close_date.slice(0,10):r.expected_close_date.toISOString().slice(0,10)):null,
    closedAt:r.closed_at?.toISOString()??null,position:Number(r.position),version:r.version,
    createdAt:r.created_at.toISOString(),updatedAt:r.updated_at.toISOString(),
  };
}
export async function fetchRecord(tx:Tx,me:Identity,kind:Kind,id:string) {
  const [record]=await rows(tx,`${recordSelect} WHERE r.workspace_id=$1 AND r.kind=$2 AND r.id=$3`,[me.workspaceId,kind,id]);
  if (!record) fail(404,"Record not found.");
  return serializeRecord(record);
}
const companyFields=["name","website","industry","notes"];
const contactFields=["name","email","phone","jobTitle","companyId","notes"];
const dealFields=["title","value","stageId","ownerId","companyId","contactId","expectedCloseDate"];
const text=(max:number)=>z.string().trim().max(max);
const fields=z.object({
  name:text(200), title:text(200),website:z.string().trim().max(2000)
    .transform(v=>v&&!/^https?:\/\//i.test(v)?`https://${v}`:v)
    .refine(v=>v===""||z.url({protocol:/^https?$/}).safeParse(v).success,"Use an http or https website."),
  industry:text(100),notes:z.string().max(20000),email:z.union([z.literal(""),z.email().max(254)]),
  phone:text(50),jobTitle:text(150),
  companyId:idSchema.nullable(),contactId:idSchema.nullable(),ownerId:idSchema.nullable(),stageId:idSchema,
  value:z.number().finite().nonnegative().lt(1e12),
  expectedCloseDate:z.iso.date().nullable(),version:z.number().int().positive(),
}).partial().strict();
export function recordInput(kind:Kind,body:unknown) {
  const generated=CreateRecordBody.strict().safeParse(body);
  if (!generated.success) fail(400,"Please check the submitted fields.");
  const result=fields.safeParse(generated.data);
  if (!result.success) fail(400,"Please check the submitted fields. Use valid dates, email addresses, and positive deal values.");
  const allowed=kind==="companies"?companyFields:kind==="contacts"?contactFields:dealFields;
  for (const key of Object.keys(result.data)) if(key!=="version"&&!allowed.includes(key)) fail(400,"This field cannot be changed on this type of record.");
  return result.data;
}
export async function checkLinks(tx:Tx,me:Identity,kind:Kind,data:ReturnType<typeof recordInput>) {
  if(data.companyId) {
    if(!(await rows(tx,"SELECT id FROM dealflow.records WHERE workspace_id=$1 AND id=$2 AND kind='companies' FOR KEY SHARE",[me.workspaceId,data.companyId])).length) fail(400,"Choose a company in your workspace.");
  }
  if(data.contactId) {
    const [contact]=await rows(tx,"SELECT id,company_id FROM dealflow.records WHERE workspace_id=$1 AND id=$2 AND kind='contacts' FOR KEY SHARE",[me.workspaceId,data.contactId]);
    if(!contact) fail(400,"Choose a contact in your workspace.");
    if(data.companyId && contact.company_id && contact.company_id!==data.companyId) fail(400,"The selected contact belongs to another company.");
  }
  if(data.ownerId && !(await rows(tx,"SELECT id FROM dealflow.members WHERE workspace_id=$1 AND id=$2 FOR KEY SHARE",[me.workspaceId,data.ownerId])).length) fail(400,"Choose an owner in your workspace.");
  if(kind==="deals"&&data.stageId) {
    const [stage]=await rows(tx,"SELECT type FROM dealflow.stages WHERE workspace_id=$1 AND id=$2 FOR KEY SHARE",[me.workspaceId,data.stageId]);
    if(!stage) fail(400,"Choose a stage in your workspace.");
    return stage.type as string;
  }
  return "open";
}
export const fieldColumns: Record<string,string> = {
  name:"name",website:"website",industry:"industry",notes:"notes",email:"email",phone:"phone",jobTitle:"job_title",
  companyId:"company_id",contactId:"contact_id",title:"title",value:"value",stageId:"stage_id",ownerId:"owner_id",expectedCloseDate:"expected_close_date",
};
