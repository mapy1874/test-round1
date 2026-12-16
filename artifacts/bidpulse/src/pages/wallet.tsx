import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import {
  useGetWallet,
  getGetWalletQueryKey,
  useListLedgerEntries,
  getListLedgerEntriesQueryKey,
  usePurchaseCredits,
  useRefundCredits,
} from "@workspace/api-client-react";
import { useMe } from "@/components/shell";
import { PageHead, Stat, NeedAuth, Empty, ErrorBox } from "@/components/bits";
import { money, errMsg, newKey, fmtDate } from "@/lib/bp";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const PRESETS = [5000, 25000, 100000, 500000];

export default function WalletPage() {
  const { user, isLoading } = useMe();
  const qc = useQueryClient();
  const { toast } = useToast();
  const w = useGetWallet({ query: { queryKey: getGetWalletQueryKey(), enabled: !!user } });
  const ledger = useListLedgerEntries({ query: { queryKey: getListLedgerEntriesQueryKey(), enabled: !!user } });
  const buy = usePurchaseCredits();
  const refund = useRefundCredits();
  const [amt, setAmt] = useState(25000);
  const [refundAmt, setRefundAmt] = useState("");
  const [reason, setReason] = useState("");

  if (isLoading) return <Skeleton className="h-96" />;
  if (!user) return <NeedAuth />;

  const after = () => { qc.invalidateQueries({ queryKey: getGetWalletQueryKey() }); qc.invalidateQueries({ queryKey: getListLedgerEntriesQueryKey() }); };
  const d = w.data;

  return (
    <div>
      <PageHead kicker="Prepaid credit" title="Wallet." />
      {w.isError ? <ErrorBox msg={errMsg(w.error)} retry={() => w.refetch()} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="sm:col-span-2"><Stat tone="primary" label="Available to bid" value={w.isLoading ? "--" : money(d?.availableCents)} hint={`${money(d?.totalCents)} total on account`} /></div>
          <Stat label="Held on live bids" value={money(d?.heldCents)} hint="Released if outbid" />
          <Stat label="In escrow" value={money(d?.escrowCents)} hint="Won lots awaiting receipt" />
          <Stat tone="accent" label="Seller payouts" value={money(d?.sellerPayoutsCents)} hint="Net of platform fee" />
        </div>
      )}

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <div className="rounded-md border border-card-border bg-card p-6">
          <h2 className="font-display text-2xl">Add credit</h2>
          <p className="mt-1 text-sm text-muted-foreground">Secured by Stripe Checkout. Credit lands instantly.</p>
          <div className="mt-5 grid grid-cols-4 gap-2">
            {PRESETS.map((p) => (
              <button key={p} onClick={() => setAmt(p)} className={cn("tabular rounded-sm border py-3 text-sm transition", amt === p ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-foreground/40")} data-testid={`button-preset-${p}`}>{money(p).replace(".00", "")}</button>
            ))}
          </div>
          <button disabled={buy.isPending} onClick={() => buy.mutate({ data: { amountCents: amt, idempotencyKey: newKey() } }, { onSuccess: (r) => { qc.setQueryData(getGetWalletQueryKey(), r.wallet); after(); toast({ title: `${money(amt)} added`, description: `Receipt ${r.receiptId} · ${r.checkoutMode}` }); }, onError: (e) => toast({ title: "Checkout failed", description: errMsg(e), variant: "destructive" }) })} className="mt-4 w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-60" data-testid="button-purchase-credits">
            {buy.isPending ? "Opening Checkout" : `Pay ${money(amt)} with Stripe`}
          </button>
        </div>
        <form className="rounded-md border border-card-border bg-card p-6" onSubmit={(e) => { e.preventDefault(); refund.mutate({ data: { amountCents: Math.round(Number(refundAmt) * 100), idempotencyKey: newKey(), reason: reason || null } }, { onSuccess: (r) => { qc.setQueryData(getGetWalletQueryKey(), r.wallet); after(); setRefundAmt(""); setReason(""); toast({ title: "Refund issued", description: r.refundId }); }, onError: (e) => toast({ title: "Refund failed", description: errMsg(e), variant: "destructive" }) }); }}>
          <h2 className="font-display text-2xl">Refund unused credit</h2>
          <p className="mt-1 text-sm text-muted-foreground">Up to <span className="tabular">{money(d?.availableCents)}</span> back to your original card. Held credit can't be refunded.</p>
          <div className="mt-5 flex gap-2">
            <input className="tabular flex-1 rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" inputMode="decimal" placeholder="Amount, e.g. 120.00" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value.replace(/[^\d.]/g, ""))} required data-testid="input-refund-amount" />
            <button type="button" onClick={() => setRefundAmt(((d?.availableCents ?? 0) / 100).toFixed(2))} className="rounded-md border border-border px-3 text-xs" data-testid="button-refund-max">Max</button>
          </div>
          <input className="mt-2 w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="input-refund-reason" />
          <button disabled={refund.isPending} className="mt-4 w-full rounded-md border border-primary py-3 font-semibold text-primary disabled:opacity-60" data-testid="button-refund-credits">{refund.isPending ? "Refunding" : "Request refund"}</button>
        </form>
      </div>

      <div className="mt-10">
        <div className="mb-3 flex items-end justify-between">
          <h2 className="font-display text-2xl">Ledger</h2>
          <span className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Append-only · double entry</span>
        </div>
        {ledger.isLoading ? <Skeleton className="h-48" /> : !ledger.data?.length ? (
          <Empty icon={<BookOpen className="h-6 w-6" />} title="A clean page" body="Every credit, hold, capture and payout will be written here, never edited." />
        ) : (
          <div className="overflow-x-auto rounded-md border border-card-border bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                <tr className="border-b border-border"><th className="px-4 py-3">#</th><th className="px-4 py-3">When</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Debit</th><th className="px-4 py-3">Credit</th><th className="px-4 py-3">Memo</th><th className="px-4 py-3 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ledger.data.map((l) => (
                  <tr key={l.id} data-testid={`row-ledger-${l.id}`}>
                    <td className="tabular px-4 py-2.5 text-muted-foreground">{l.id}</td>
                    <td className="tabular px-4 py-2.5 whitespace-nowrap text-xs">{fmtDate(l.createdAt)}</td>
                    <td className="px-4 py-2.5"><span className="rounded-sm bg-secondary px-1.5 py-0.5 text-[10px] uppercase tracking-wider">{l.entryType.replace(/_/g, " ")}</span></td>
                    <td className="tabular px-4 py-2.5 text-xs">{l.debitAccount}</td>
                    <td className="tabular px-4 py-2.5 text-xs">{l.creditAccount}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{l.description}</td>
                    <td className="tabular px-4 py-2.5 text-right font-semibold">{money(l.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
