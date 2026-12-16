import { useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { PackageOpen, Truck, CheckCircle2, AlertTriangle } from "lucide-react";
import {
  useListOrders,
  getListOrdersQueryKey,
  useGetOrder,
  getGetOrderQueryKey,
  useSubmitShippingAddress,
  useShipOrder,
  useConfirmOrderReceipt,
  useOpenOrderDispute,
  getGetWalletQueryKey,
  type OrderDetail,
} from "@workspace/api-client-react";
import { useMe } from "@/components/shell";
import { PageHead, NeedAuth, Empty, ErrorBox } from "@/components/bits";
import { money, errMsg, fmtDate, useNow, splitMs } from "@/lib/bp";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const inp = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const STEPS = ["escrow_held", "shipped", "completed_paid"];
const LABEL: Record<string, string> = { escrow_held: "In escrow", shipped: "Shipped", completed_paid: "Paid out", disputed: "Disputed · frozen", refunded_buyer: "Refunded" };

function useInvalidate(id: number) {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: getListOrdersQueryKey() }); qc.invalidateQueries({ queryKey: getGetOrderQueryKey(id) }); qc.invalidateQueries({ queryKey: getGetWalletQueryKey() }); };
}

function SLA({ shipByAt }: { shipByAt: string }) {
  const now = useNow(1000);
  const ms = new Date(shipByAt).getTime() - now;
  const t = splitMs(ms);
  return <span className={cn("tabular text-xs", ms < 86400000 ? "text-destructive" : "text-muted-foreground")}>{ms <= 0 ? "SLA breached" : `Ship within ${t.d}d ${t.h}h ${t.m}m`}</span>;
}

function OrderPanel({ id, asSeller }: { id: number; asSeller: boolean }) {
  const { toast } = useToast();
  const q = useGetOrder(id, { query: { enabled: !!id, queryKey: getGetOrderQueryKey(id) } });
  const inval = useInvalidate(id);
  const addr = useSubmitShippingAddress();
  const ship = useShipOrder();
  const confirmR = useConfirmOrderReceipt();
  const dispute = useOpenOrderDispute();
  const [a, setA] = useState({ recipientName: "", street: "", city: "", state: "", postalCode: "", country: "US" });
  const [s, setS] = useState({ carrier: "UPS", trackingNumber: "" });
  const [dz, setDz] = useState({ reason: "", details: "" });
  const [showDispute, setShowDispute] = useState(false);
  const o = q.data;
  const fail = (t: string) => (e: unknown) => toast({ title: t, description: errMsg(e), variant: "destructive" });
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (!o) return <ErrorBox msg={errMsg(q.error)} retry={() => q.refetch()} />;

  return (
    <div className="space-y-5 border-t border-border pt-5">
      <div className="grid gap-4 text-sm sm:grid-cols-3">
        <div><div className="text-[10px] uppercase tracking-widest text-muted-foreground">Hammer</div><div className="tabular font-semibold">{money(o.finalPriceCents)}</div></div>
        <div><div className="text-[10px] uppercase tracking-widest text-muted-foreground">Platform fee</div><div className="tabular">{money(o.platformFeeCents)}</div></div>
        <div><div className="text-[10px] uppercase tracking-widest text-muted-foreground">Seller payout</div><div className="tabular">{money(o.sellerPayoutCents)}</div></div>
      </div>
      {o.shippingAddress && <div className="rounded-sm bg-secondary p-3 text-sm"><div className="text-[10px] uppercase tracking-widest text-muted-foreground">Ship to</div>{o.shippingAddress.recipientName}, {o.shippingAddress.street}, {o.shippingAddress.city}, {o.shippingAddress.state} {o.shippingAddress.postalCode}, {o.shippingAddress.country}</div>}
      {o.trackingNumber && <div className="text-sm"><Truck className="mr-1.5 inline h-4 w-4 text-primary" />{o.carrier} <span className="tabular">{o.trackingNumber}</span> · shipped {fmtDate(o.shippedAt)}{o.autoReleaseAt && <span className="text-muted-foreground"> · auto-release {fmtDate(o.autoReleaseAt)}</span>}</div>}
      {o.disputeReason && <div className="rounded-sm border border-destructive/30 bg-destructive/5 p-3 text-sm"><b>Dispute:</b> {o.disputeReason} — {o.disputeDetails}{o.disputeResolutionNotes && <div className="mt-1 text-muted-foreground">Resolution: {o.disputeResolutionNotes}</div>}</div>}

      {!asSeller && o.status === "escrow_held" && !o.shippingAddress && (
        <form className="grid gap-2 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); addr.mutate({ id, data: a }, { onSuccess: () => { inval(); toast({ title: "Address sent to seller" }); }, onError: fail("Address rejected") }); }}>
          {(["recipientName", "street", "city", "state", "postalCode", "country"] as const).map((k) => (
            <input key={k} className={cn(inp, k === "street" && "sm:col-span-2")} placeholder={k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())} value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} required data-testid={`input-${k}`} />
          ))}
          <button disabled={addr.isPending} className="sm:col-span-2 rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground" data-testid="button-submit-address">Send shipping address</button>
        </form>
      )}
      {asSeller && o.status === "escrow_held" && (
        o.shippingAddress ? (
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); ship.mutate({ id, data: s }, { onSuccess: () => { inval(); toast({ title: "Marked shipped" }); }, onError: fail("Couldn't dispatch") }); }}>
            <select className={inp + " sm:w-32"} value={s.carrier} onChange={(e) => setS({ ...s, carrier: e.target.value })} data-testid="select-carrier">{["UPS", "FedEx", "USPS", "DHL"].map((c) => <option key={c}>{c}</option>)}</select>
            <input className={inp + " tabular"} placeholder="Tracking number" value={s.trackingNumber} onChange={(e) => setS({ ...s, trackingNumber: e.target.value })} required minLength={4} data-testid="input-tracking" />
            <button disabled={ship.isPending} className="rounded-md bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-ship">Dispatch</button>
          </form>
        ) : <p className="text-sm text-muted-foreground">Waiting on the buyer's shipping address.</p>
      )}
      {!asSeller && o.status === "shipped" && (
        <div className="flex flex-wrap gap-2">
          <button disabled={confirmR.isPending} onClick={() => confirmR.mutate({ id }, { onSuccess: () => { inval(); toast({ title: "Receipt confirmed", description: "Seller payout released." }); }, onError: fail("Couldn't confirm") })} className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground" data-testid="button-confirm-receipt"><CheckCircle2 className="mr-1.5 inline h-4 w-4" />Confirm it arrived</button>
          <button onClick={() => setShowDispute(!showDispute)} className="rounded-md border border-destructive/40 px-5 py-2.5 text-sm font-semibold text-destructive" data-testid="button-toggle-dispute"><AlertTriangle className="mr-1.5 inline h-4 w-4" />Something's wrong</button>
        </div>
      )}
      {!asSeller && (o.status === "shipped" || o.status === "escrow_held") && showDispute && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); dispute.mutate({ id, data: dz }, { onSuccess: () => { inval(); setShowDispute(false); toast({ title: "Dispute opened", description: "Funds frozen pending review." }); }, onError: fail("Couldn't open dispute") }); }}>
          <input className={inp} placeholder="Reason (e.g. Not as described)" value={dz.reason} onChange={(e) => setDz({ ...dz, reason: e.target.value })} required minLength={4} data-testid="input-dispute-reason" />
          <textarea className={inp + " min-h-20"} placeholder="Details for the moderation desk" value={dz.details} onChange={(e) => setDz({ ...dz, details: e.target.value })} required minLength={10} data-testid="input-dispute-details" />
          <button disabled={dispute.isPending} className="rounded-md bg-destructive px-5 py-2 text-sm font-semibold text-destructive-foreground" data-testid="button-open-dispute">File dispute</button>
        </form>
      )}
      {!asSeller && o.status === "escrow_held" && !showDispute && <button onClick={() => setShowDispute(true)} className="text-xs text-muted-foreground underline" data-testid="button-dispute-link">Open a dispute</button>}
    </div>
  );
}

function OrderRow({ o, asSeller }: { o: OrderDetail; asSeller: boolean }) {
  const [open, setOpen] = useState(false);
  const idx = STEPS.indexOf(o.status);
  return (
    <li className="rounded-md border border-card-border bg-card p-4" data-testid={`card-order-${o.id}`}>
      <div className="flex gap-4">
        <img src={o.auctionImageUrl} alt="" className="h-20 w-20 rounded-sm object-cover" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/auctions/${o.auctionId}`} className="font-display text-lg hover:text-primary">{o.auctionTitle}</Link>
            <span className={cn("rounded-sm px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider", o.status === "disputed" ? "bg-destructive/10 text-destructive" : o.status === "completed_paid" ? "bg-[hsl(168_45%_32%/.12)] text-[hsl(168_45%_28%)]" : "bg-secondary")} data-testid={`status-order-${o.id}`}>{LABEL[o.status]}</span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">#{o.id} · {asSeller ? `to @${o.buyerUsername}` : `from @${o.sellerUsername}`} · <span className="tabular text-foreground">{money(o.finalPriceCents)}</span> · {fmtDate(o.createdAt)}</div>
          <div className="mt-3 flex items-center gap-1.5">
            {STEPS.map((s, i) => <div key={s} className={cn("h-1 flex-1 rounded-full", idx >= i ? "bg-primary" : "bg-border")} />)}
          </div>
          <div className="mt-2 flex items-center justify-between">
            {o.status === "escrow_held" ? <SLA shipByAt={o.shipByAt} /> : <span />}
            <button onClick={() => setOpen(!open)} className="text-xs font-semibold text-primary" data-testid={`button-expand-${o.id}`}>{open ? "Close" : "Manage"}</button>
          </div>
        </div>
      </div>
      {open && <div className="mt-4"><OrderPanel id={o.id} asSeller={asSeller} /></div>}
    </li>
  );
}

export default function Orders() {
  const { user, isLoading } = useMe();
  const [role, setRole] = useState<"buyer" | "seller">("buyer");
  const params = { role };
  const q = useListOrders(params, { query: { enabled: !!user, queryKey: getListOrdersQueryKey(params) } });
  if (isLoading) return <Skeleton className="h-96" />;
  if (!user) return <NeedAuth />;
  return (
    <div>
      <PageHead kicker="Fulfillment" title="Orders.">
        <div className="flex rounded-md border border-border p-1">
          {(["buyer", "seller"] as const).map((r) => (
            <button key={r} onClick={() => setRole(r)} className={cn("rounded-sm px-4 py-1.5 text-sm capitalize transition", role === r ? "bg-foreground text-background" : "text-muted-foreground")} data-testid={`button-role-${r}`}>{r === "buyer" ? "Won" : "Sold"}</button>
          ))}
        </div>
      </PageHead>
      {q.isLoading ? <Skeleton className="h-48" /> : q.isError ? <ErrorBox msg={errMsg(q.error)} retry={() => q.refetch()} /> : !q.data?.length ? (
        <Empty icon={<PackageOpen className="h-6 w-6" />} title={role === "buyer" ? "No wins yet" : "Nothing sold yet"} body={role === "buyer" ? "When the hammer falls your way, the lot lands here with escrow, shipping and receipt steps." : "Sold lots appear here with a 5-day dispatch clock."} action={<Link href={role === "buyer" ? "/" : "/sell"} className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">{role === "buyer" ? "Browse the floor" : "Consign a lot"}</Link>} />
      ) : (
        <ul className="space-y-3">{q.data.map((o) => <OrderRow key={o.id} o={o} asSeller={role === "seller"} />)}</ul>
      )}
    </div>
  );
}
