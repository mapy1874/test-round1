import { Router, type IRouter } from "express";
import { ListRecordsQueryParams, ListRecordsResponse, GetRecordResponse, MoveDealBody } from "@workspace/api-zod";
import { endpoint, validate } from "../lib/http";
import { rows, fail, audit } from "../lib/store";
import { kindSchema,idSchema,recordSelect,serializeRecord,fetchRecord,recordInput,checkLinks,fieldColumns } from "../lib/records";
import { z } from "zod";

const router:IRouter=Router();
router.get("/records/:kind",endpoint(async(tx,req,_res,me)=>{
  const kind=validate(kindSchema,req.params.kind),query=validate(ListRecordsQueryParams,req.query);
  const page=query.page??1,limit=query.limit??20,search=(query.search??"").slice(0,200);
  const companyId=query.companyId?validate(idSchema,query.companyId):null;
  const values=[me.workspaceId,kind,`%${search.replace(/[\\%_]/g,"\\$&")}%`,companyId];
  const where=`r.workspace_id=$1 AND r.kind=$2 AND (r.name ILIKE $3 OR r.title ILIKE $3 OR r.email ILIKE $3) AND ($4::uuid IS NULL OR r.company_id=$4)`;
  const [count]=await rows(tx,`SELECT count(*)::integer AS total FROM dealflow.records r WHERE ${where}`,values);
  const records=await rows(tx,`${recordSelect} WHERE ${where} ORDER BY r.updated_at DESC,r.id LIMIT $5 OFFSET $6`,[...values,limit,(page-1)*limit]);
  return ListRecordsResponse.parse({items:records.map(serializeRecord),total:count?.total??0,page,limit});
}));
router.get("/records/:kind/:id",endpoint(async(tx,req,_res,me)=>{
  const kind=validate(kindSchema,req.params.kind),id=validate(idSchema,req.params.id);
  return GetRecordResponse.parse(await fetchRecord(tx,me,kind,id));
}));
router.post("/records/:kind",endpoint(async(tx,req,_res,me)=>{
  const kind=validate(kindSchema,req.params.kind);
  const input=recordInput(kind,req.body);
  if(kind==="deals"?!input.title?.trim():!input.name?.trim()) fail(400,kind==="deals"?"A deal title is required.":"A name is required.");
  if(kind==="deals") {
    if(!input.stageId) {
      const [stage]=await rows(tx,"SELECT id FROM dealflow.stages WHERE workspace_id=$1 AND type='open' ORDER BY position LIMIT 1",[me.workspaceId]);
      if(!stage) fail(400,"Create an open pipeline stage first.");
      input.stageId=stage.id;
    }
    input.ownerId=input.ownerId===undefined?me.userId:input.ownerId;
  }
  const stageType=await checkLinks(tx,me,kind,input);
  const entries=Object.entries(input).filter(([key])=>key!=="version");
  const columns=entries.map(([key])=>fieldColumns[key]!);
  const values:unknown[]=[me.workspaceId,kind,...entries.map(([,value])=>value)];
  const [position]=await rows(tx,"SELECT COALESCE(max(position),0)+1024 AS position FROM dealflow.records WHERE workspace_id=$1 AND kind=$2 AND stage_id IS NOT DISTINCT FROM $3",[me.workspaceId,kind,input.stageId??null]);
  values.push(position?.position??1024,stageType!=="open"?new Date():null);
  const [created]=await rows(tx,`INSERT INTO dealflow.records(workspace_id,kind,${columns.join(",")},position,closed_at)
    VALUES(${values.map((_,i)=>`$${i+1}`).join(",")}) RETURNING id`,values);
  await audit(tx,me,`${kind==="companies"?"Company":kind==="contacts"?"Contact":"Deal"} created`);
  return GetRecordResponse.parse(await fetchRecord(tx,me,kind,created!.id));
}));
router.patch("/records/:kind/:id",endpoint(async(tx,req,_res,me)=>{
  const kind=validate(kindSchema,req.params.kind),id=validate(idSchema,req.params.id),input=recordInput(kind,req.body);
  const [existing]=await rows(tx,"SELECT * FROM dealflow.records WHERE workspace_id=$1 AND id=$2 AND kind=$3 FOR UPDATE",[me.workspaceId,id,kind]);
  if(!existing) fail(404,"Record not found.");
  if(input.version!==existing.version) fail(409,"This record was changed by a teammate. Refresh it before saving again.");
  if(input.name!==undefined&&!input.name.trim()||input.title!==undefined&&!input.title.trim()) fail(400,"The name or title cannot be empty.");
  // Validate merged links, not just submitted fields.
  const merged={...input,companyId:input.companyId===undefined?existing.company_id:input.companyId,
    contactId:input.contactId===undefined?existing.contact_id:input.contactId,
    ownerId:input.ownerId===undefined?existing.owner_id:input.ownerId,
    stageId:input.stageId===undefined?existing.stage_id:input.stageId};
  const stageType=await checkLinks(tx,me,kind,merged);
  const entries=Object.entries(input).filter(([key])=>key!=="version");
  if(!entries.length) fail(400,"No changes were submitted.");
  const values:unknown[]=[me.workspaceId,id,input.version,...entries.map(([,value])=>value)];
  const updates=entries.map(([key],i)=>`${fieldColumns[key]}=$${i+4}`);
  if(kind==="deals"&&input.stageId&&input.stageId!==existing.stage_id) {
    values.push(stageType==="open"?null:new Date());
    updates.push(`closed_at=$${values.length}`);
    const [position]=await rows(tx,"SELECT COALESCE(max(position),0)+1024 AS p FROM dealflow.records WHERE workspace_id=$1 AND stage_id=$2",[me.workspaceId,input.stageId]);
    values.push(position?.p??1024);updates.push(`position=$${values.length}`);
  }
  await tx.query(`UPDATE dealflow.records SET ${updates.join(",")},version=version+1,updated_at=now() WHERE workspace_id=$1 AND id=$2 AND version=$3`,values);
  await audit(tx,me,`${kind==="companies"?"Company":kind==="contacts"?"Contact":"Deal"} updated`);
  return GetRecordResponse.parse(await fetchRecord(tx,me,kind,id));
}));
router.delete("/records/:kind/:id",endpoint(async(tx,req,_res,me)=>{
  const kind=validate(kindSchema,req.params.kind),id=validate(idSchema,req.params.id),version=validate(z.coerce.number().int().positive(),req.query.version);
  const [existing]=await rows(tx,"SELECT version FROM dealflow.records WHERE workspace_id=$1 AND kind=$2 AND id=$3 FOR UPDATE",[me.workspaceId,kind,id]);
  if(!existing) fail(404,"Record not found.");
  if(existing.version!==version) fail(409,"This record changed. Refresh before deleting it.");
  await tx.query("DELETE FROM dealflow.records WHERE workspace_id=$1 AND kind=$2 AND id=$3 AND version=$4",[me.workspaceId,kind,id,version]);
  await audit(tx,me,`${kind==="companies"?"Company":kind==="contacts"?"Contact":"Deal"} deleted`);
  return {message:"Record deleted."};
}));
router.get("/pipeline",endpoint(async(tx,_req,_res,me)=>{
  const stages=await rows(tx,"SELECT id,name,color,position,type FROM dealflow.stages WHERE workspace_id=$1 ORDER BY position,id",[me.workspaceId]);
  const deals=await rows(tx,`${recordSelect} WHERE r.workspace_id=$1 AND r.kind='deals' ORDER BY r.position,r.id`,[me.workspaceId]);
  return {stages,deals:deals.map(serializeRecord)};
}));
router.post("/deals/:id/move",endpoint(async(tx,req,_res,me)=>{
  const id=validate(idSchema,req.params.id),input=validate(MoveDealBody,req.body);
  validate(idSchema,input.stageId);
  if(!Number.isFinite(input.position)||Math.abs(input.position)>1e15) fail(400,"Invalid deal position.");
  const [existing]=await rows(tx,"SELECT stage_id,version FROM dealflow.records WHERE workspace_id=$1 AND id=$2 AND kind='deals' FOR UPDATE",[me.workspaceId,id]);
  if(!existing) fail(404,"Deal not found.");
  if(existing.version!==input.version) fail(409,"This deal changed while you were moving it. The board has been refreshed.");
  const [stage]=await rows(tx,"SELECT type FROM dealflow.stages WHERE workspace_id=$1 AND id=$2 FOR KEY SHARE",[me.workspaceId,input.stageId]);
  if(!stage) fail(400,"Choose a stage in your workspace.");
  await tx.query(`UPDATE dealflow.records SET stage_id=$1,position=$2,version=version+1,updated_at=now(),
    closed_at=CASE WHEN $3='open' THEN NULL WHEN stage_id<>$1 THEN now() ELSE closed_at END
    WHERE workspace_id=$4 AND id=$5 AND version=$6`,[input.stageId,input.position,stage.type,me.workspaceId,id,input.version]);
  await audit(tx,me,stage.type==="won"?"Deal won":stage.type==="lost"?"Deal lost":"Deal moved");
  return GetRecordResponse.parse(await fetchRecord(tx,me,"deals",id));
}));
export default router;
