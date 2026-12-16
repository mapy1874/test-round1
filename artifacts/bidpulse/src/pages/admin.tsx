import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Scale, Flag, ScrollText, RefreshCw } from "lucide-react";
import {
  useGetAdminOverview,
  getGetAdminOverviewQueryKey,
  useListAdminDisputes,
  getListAdminDisputesQueryKey,
  useResolveOrderDispute,
  useListShillFlags,
  getListShillFlagsQueryKey,
  useReviewShillFlag,
  useListAdminAuditLogs,
  getListAdminAuditLogsQueryKey,
  useTriggerSettlementSweep,
} from "@workspace/api-client-react";
import { useMe } from "@/components/shell";
import { PageHead, Stat, Empty, NeedAuth } from "@/components/bits";
import { money, errMsg, fmtDate } from "@/lib/bp";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export default function Admin() {
  const { user, isLoading } = useMe();
  const isAdmin = user?.role === "admin";
  const qc = useQueryClient();
  const { toast } = useToast();
  const ov = useGetAdminOverview({ query: { queryKey: getGetAdminOverviewQueryKey(), enabled: isAdmin } });
  const disputes = useListAdminDisputes({ query: { queryKey: getListAdminDisputesQueryKey(), enabled: isAdmin } });
  const flags = useListShillFlags({ query: { queryKey: getListShillFlagsQueryKey(), enabled: isAdmin } });
  const logs = useListAdminAuditLogs({ query: { queryKey: getListAdminAuditLogsQueryKey(), enabled: isAdmin } });
  const resolve = useResolveOrderDispute();
  const review = useReviewShillFlag();
  const sweep = useTriggerSettlementSweep();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<"disputes" | "flags" | "audit">("disputes");
  const refresh = () => [getGetAdminOverviewQueryKey(), getListAdminDisputesQueryKey(), getListShillFlagsQueryKey(), getListAdminAuditLogsQueryKey()].forEach((k) => qc.invalidateQueries({ queryKey: k }));
  const fail = (e: unknown) => toast({ title: "Action failed", description: errMsg(e), variant: "destructive" });

  if (isLoading) return <Skeleton className="h-96" />;
  if (!user) return <NeedAuth />;
  if (!isAdmin) return <Empty icon={<Scale className="h-6 w-6" />} title="Moderators only" body="This console is reserved for the BidPulse trust desk." />;
  const o = ov.data;

  return (
    <div>
      <PageHead kicker="Trust desk" title="Moderation.">
        <button disabled={sweep.isPending} onClick={() => sweep.mutate(undefined, { onSuccess: (r) => { refresh(); toast({ title: "Sweep complete", description: `${r.settledAuctions} lots settled, ${r.autoReleasedOrders} orders auto-released.` }); }, onError: fail })} className="flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground" data-testid="button-settlement-sweep">
          <RefreshCw className={cn("h-4 w-4", sweep.isPending && "animate-spin")} /> Run settlement sweep
        </button>
      </PageHead>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat tone="primary" label="Escrow held" value={money(o?.totalEscrowCents)} />
        <Stat label="Platform fees" value={money(o?.platformFeesCents)} />
        <Stat label="Open disputes / flags" value={`${o?.openDisputesCount ?? 0} / ${o?.openShillFlagsCount ?? 0}`} />
        <Stat label="Reconciliation" value={o?.lastReconciliationStatus ?? "--"} hint={`${o?.totalUsersCount ?? 0} users · ${o?.activeAuctionsCount ?? 0} live · ${fmtDate(o?.lastReconciliationAt)}`} />
      </div>

      <div className="mt-8 flex gap-1 border-b border-border">
        {([["disputes", "Frozen disputes", Scale], ["flags", "Shill flags", Flag], ["audit", "Audit log", ScrollText]] as const).map(([k, l, I]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("flex items-center gap-2 border-b-2 px-4 py-3 text-sm -mb-px", tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground")} data-testid={`tab-${k}`}><I className="h-4 w-4" />{l}</button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "disputes" && (disputes.isLoading ? <Skeleton className="h-40" /> : !disputes.data?.length ? <Empty icon={<Scale className="h-6 w-6" />} title="No frozen funds" body="Every escrow is flowing. Disputes land here when a buyer flags a lot." /> : (
          <ul className="space-y-3">
            {disputes.data.map((d) => (
              <li key={d.id} className="rounded-md border border-card-border bg-card p-5" data-testid={`card-dispute-${d.id}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-display text-lg">{d.auctionTitle}</span>
                  <span className="tabular text-sm">{money(d.finalPriceCents)} · @{d.buyerUsername} vs @{d.sellerUsername}</span>
                </div>
                <p className="mt-2 text-sm"><b>{d.disputeReason}</b> — <span className="text-muted-foreground">{d.disputeDetails}</span></p>
                {d.status === "disputed" ? (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Resolution notes" value={notes[`d${d.id}`] ?? ""} onChange={(e) => setNotes({ ...notes, [`d${d.id}`]: e.target.value })} data-testid={`input-dispute-notes-${d.id}`} />
                    {(["refund_buyer", "release_to_seller"] as const).map((dec) => (
                      <button key={dec} disabled={resolve.isPending || (notes[`d${d.id}`] ?? "").length < 4} onClick={() => resolve.mutate({ orderId: d.id, data: { decision: dec, notes: notes[`d${d.id}`] } }, { onSuccess: () => { refresh(); toast({ title: "Dispute resolved" }); }, onError: fail })} className={cn("rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-40", dec === "refund_buyer" ? "border border-primary text-primary" : "bg-primary text-primary-foreground")} data-testid={`button-${dec}-${d.id}`}>{dec === "refund_buyer" ? "Refund buyer" : "Release to seller"}</button>
                    ))}
                  </div>
                ) : <p className="mt-2 text-xs text-muted-foreground">Resolved: {d.disputeResolutionNotes}</p>}
              </li>
            ))}
          </ul>
        ))}
        {tab === "flags" && (flags.isLoading ? <Skeleton className="h-40" /> : !flags.data?.length ? <Empty icon={<Flag className="h-6 w-6" />} title="No suspicious paddles" body="Detector flags bidding rings and self-bids here." /> : (
          <ul className="space-y-3">
            {flags.data.map((f) => (
              <li key={f.id} className="rounded-md border border-card-border bg-card p-5" data-testid={`card-flag-${f.id}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase", f.severity === "high" ? "bg-destructive text-destructive-foreground" : "bg-accent text-accent-foreground")}>{f.severity}</span>
                  <span className="font-semibold">@{f.suspectUsername}</span>
                  <span className="text-sm text-muted-foreground">on {f.auctionTitle}</span>
                  <span className="ml-auto text-xs uppercase text-muted-foreground">{f.status.replace("_", " ")}</span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{f.reason}</p>
                {f.status === "open" ? (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Review notes" value={notes[`f${f.id}`] ?? ""} onChange={(e) => setNotes({ ...notes, [`f${f.id}`]: e.target.value })} data-testid={`input-flag-notes-${f.id}`} />
                    {(["dismissed", "confirmed_suspended"] as const).map((st) => (
                      <button key={st} disabled={review.isPending || (notes[`f${f.id}`] ?? "").length < 4} onClick={() => review.mutate({ id: f.id, data: { status: st, notes: notes[`f${f.id}`] } }, { onSuccess: () => { refresh(); toast({ title: "Flag reviewed" }); }, onError: fail })} className={cn("rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-40", st === "dismissed" ? "border border-border" : "bg-destructive text-destructive-foreground")} data-testid={`button-${st}-${f.id}`}>{st === "dismissed" ? "Dismiss" : "Suspend"}</button>
                    ))}
                  </div>
                ) : f.reviewNotes && <p className="mt-2 text-xs text-muted-foreground">Notes: {f.reviewNotes}</p>}
              </li>
            ))}
          </ul>
        ))}
        {tab === "audit" && (logs.isLoading ? <Skeleton className="h-40" /> : !logs.data?.length ? <Empty icon={<ScrollText className="h-6 w-6" />} title="Log is empty" body="Every moderator action is written here, permanently." /> : (
          <div className="overflow-x-auto rounded-md border border-card-border bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-[10px] uppercase tracking-[0.2em] text-muted-foreground"><tr className="border-b border-border"><th className="px-4 py-3">When</th><th className="px-4 py-3">Admin</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Target</th><th className="px-4 py-3">Details</th></tr></thead>
              <tbody className="divide-y divide-border">
                {logs.data.map((l) => (
                  <tr key={l.id} data-testid={`row-audit-${l.id}`}><td className="tabular whitespace-nowrap px-4 py-2.5 text-xs">{fmtDate(l.createdAt)}</td><td className="px-4 py-2.5">@{l.adminUsername}</td><td className="tabular px-4 py-2.5 text-xs">{l.action}</td><td className="tabular px-4 py-2.5 text-xs">{l.targetType}:{l.targetId}</td><td className="px-4 py-2.5 text-xs text-muted-foreground">{l.details}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
