import { Router, type IRouter } from "express";
import { GetDashboardResponse, GetActivityResponse } from "@workspace/api-zod";
import { endpoint } from "../lib/http";
import { rows } from "../lib/store";
import { recordSelect,serializeRecord } from "../lib/records";

const router:IRouter=Router();
router.get("/dashboard",endpoint(async(tx,_req,_res,me)=>{
  const stages=await rows(tx,`SELECT s.id,s.name,s.color,s.type,count(r.id)::integer AS count,COALESCE(sum(r.value),0)::float8 AS value
    FROM dealflow.stages s LEFT JOIN dealflow.records r ON r.stage_id=s.id AND r.workspace_id=s.workspace_id AND r.kind='deals'
    WHERE s.workspace_id=$1 GROUP BY s.id ORDER BY s.position`,[me.workspaceId]);
  const [monthly]=await rows(tx,`SELECT
    count(*) FILTER(WHERE s.type='won')::integer AS won,
    count(*) FILTER(WHERE s.type='lost')::integer AS lost,
    COALESCE(sum(r.value) FILTER(WHERE s.type='won'),0)::float8 AS won_value,
    COALESCE(sum(r.value) FILTER(WHERE s.type='lost'),0)::float8 AS lost_value
    FROM dealflow.records r JOIN dealflow.stages s ON s.id=r.stage_id AND s.workspace_id=r.workspace_id
    WHERE r.workspace_id=$1 AND r.kind='deals' AND r.closed_at>=date_trunc('month',now())`,[me.workspaceId]);
  const counts=await rows(tx,"SELECT kind,count(*)::integer AS count FROM dealflow.records WHERE workspace_id=$1 GROUP BY kind",[me.workspaceId]);
  const closed=stages.filter(s=>s.type!=="open").reduce((a,s)=>a+s.count,0);
  const won=stages.filter(s=>s.type==="won").reduce((a,s)=>a+s.count,0);
  const open=stages.filter(s=>s.type==="open");
  const recent=await rows(tx,`${recordSelect} WHERE r.workspace_id=$1 AND r.kind='deals' ORDER BY r.updated_at DESC LIMIT 6`,[me.workspaceId]);
  return GetDashboardResponse.parse({
    openValue:open.reduce((a,s)=>a+s.value,0),openDeals:open.reduce((a,s)=>a+s.count,0),
    wonThisMonth:monthly?.won??0,lostThisMonth:monthly?.lost??0,wonValueThisMonth:monthly?.won_value??0,lostValueThisMonth:monthly?.lost_value??0,
    winRate:closed?Math.round(won/closed*1000)/10:0,
    totalCompanies:counts.find(c=>c.kind==="companies")?.count??0,
    totalContacts:counts.find(c=>c.kind==="contacts")?.count??0,stages,recentDeals:recent.map(serializeRecord),
  });
}));
router.get("/activity",endpoint(async(tx,_req,_res,me)=>{
  const activity=await rows(tx,"SELECT id,action,created_at FROM dealflow.audit WHERE workspace_id=$1 ORDER BY created_at DESC,id LIMIT 20",[me.workspaceId]);
  return GetActivityResponse.parse(activity.map(a=>({id:a.id,action:a.action,createdAt:a.created_at.toISOString()})));
}));
export default router;
