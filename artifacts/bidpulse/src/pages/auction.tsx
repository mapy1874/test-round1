import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck, Timer, Zap, Trophy, Wallet } from "lucide-react";
import {
  useGetAuction,
  getGetAuctionQueryKey,
  usePlaceBid,
  getGetWalletQueryKey,
  getListAuctionsQueryKey,
} from "@workspace/api-client-react";
import { Countdown, ReserveBadge, ErrorBox } from "@/components/bits";
import { money, errMsg, newKey, fmtDate, useRealtime, useClock } from "@/lib/bp";
import { useMe } from "@/components/shell";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export default function AuctionRoom() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const qc = useQueryClient();
  const { toast } = useToast();
  const { user } = useMe();
  const { setServerTime } = useClock();
  const q = useGetAuction(id, { query: { enabled: !!id, queryKey: getGetAuctionQueryKey(id) } });
  const a = q.data;
  const [img, setImg] = useState(0);
  const [amount, setAmount] = useState("");
  const [flashKey, setFlashKey] = useState(0);
  const [extended, setExtended] = useState(false);
  const extTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bid = usePlaceBid();

  const triggerExtend = () => {
    setExtended(true);
    clearTimeout(extTimer.current);
    extTimer.current = setTimeout(() => setExtended(false), 6000);
  };

  const live = useRealtime({ auctionId: id }, (m) => {
    if (m.type === "bid_placed" && m.auctionId === id) {
      setFlashKey((k) => k + 1);
      if (m.extendedByAntiSniping) triggerExtend();
    }
    if (m.type === "auction_settled" && m.auctionId === id) {
      toast({ title: "Hammer down", description: m.winnerMaskedUsername ? `Won by ${m.winnerMaskedUsername}` : "Closed without a sale." });
    }
  });

  useEffect(() => {
    if (a?.serverTime) setServerTime(a.serverTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.serverTime]);

  useEffect(() => {
    if (a && (!amount || Number(amount) * 100 < a.minNextBidCents)) setAmount((a.minNextBidCents / 100).toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.minNextBidCents]);

  if (q.isLoading)
    return (
      <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]"><Skeleton className="aspect-square w-full" /><div className="space-y-4"><Skeleton className="h-10 w-3/4" /><Skeleton className="h-32 w-full" /><Skeleton className="h-48 w-full" /></div></div>
    );
  if (q.isError || !a) return <ErrorBox msg={errMsg(q.error)} retry={() => q.refetch()} />;

  const isLive = a.status === "live";
  const isSeller = user?.id === a.sellerId;
  const cents = Math.round(Number(amount) * 100);
  const steps = [a.minNextBidCents, a.minNextBidCents + Math.max(500, Math.round(a.minNextBidCents * 0.05 / 100) * 100), a.minNextBidCents + Math.max(2500, Math.round(a.minNextBidCents * 0.15 / 100) * 100)];

  const submit = () => {
    if (!user) { toast({ title: "Sign in to bid", description: "Your paddle is waiting at the door." }); return; }
    if (!cents || cents < a.minNextBidCents) { toast({ title: "Bid too low", description: `Minimum next bid is ${money(a.minNextBidCents)}.`, variant: "destructive" }); return; }
    bid.mutate(
      { id, data: { amountCents: cents, idempotencyKey: newKey() } },
      {
        onSuccess: (r) => {
          setServerTime(r.serverTime);
          qc.setQueryData(getGetWalletQueryKey(), r.wallet);
          qc.invalidateQueries({ queryKey: getGetAuctionQueryKey(id) });
          qc.invalidateQueries({ queryKey: getListAuctionsQueryKey() });
          setFlashKey((k) => k + 1);
          if (r.extendedByAntiSniping) triggerExtend();
          toast({ title: `You lead at ${money(r.currentPriceCents)}`, description: r.extendedByAntiSniping ? "Late bid: clock extended by 2 minutes." : `${money(cents)} held from your credit.` });
        },
        onError: (e) => toast({ title: "Bid rejected", description: errMsg(e), variant: "destructive" }),
      },
    );
  };

  return (
    <div>
      <Link href="/" className="mb-6 inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground" data-testid="link-back"><ArrowLeft className="h-3.5 w-3.5" /> Back to the floor</Link>
      <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr]">
        <div className="rise">
          <div className="relative aspect-square overflow-hidden rounded-md bg-[hsl(36_25%_88%)]">
            <img key={img} src={a.imageUrls[img] ?? a.imageUrls[0]} alt={a.title} className="h-full w-full object-cover rise" data-testid="img-auction" />
            <div className="absolute left-4 top-4 rounded-sm bg-foreground/85 px-2.5 py-1 text-[10px] uppercase tracking-[0.25em] text-background">Lot {String(a.id).padStart(3, "0")}</div>
          </div>
          {a.imageUrls.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {a.imageUrls.map((u, i) => (
                <button key={u + i} onClick={() => setImg(i)} className={cn("h-16 w-16 shrink-0 overflow-hidden rounded-sm border-2 transition", i === img ? "border-primary" : "border-transparent opacity-60 hover:opacity-100")} data-testid={`button-thumb-${i}`}>
                  <img src={u} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="mt-8">
            <div className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Catalogue note</div>
            <p className="mt-2 whitespace-pre-line leading-relaxed text-foreground/85" data-testid="text-description">{a.description}</p>
            <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-[10px] uppercase tracking-widest text-muted-foreground">Category</dt><dd>{a.category}</dd></div>
              <div><dt className="text-[10px] uppercase tracking-widest text-muted-foreground">Condition</dt><dd>{a.condition}</dd></div>
              <div><dt className="text-[10px] uppercase tracking-widest text-muted-foreground">Consignor</dt><dd className="flex items-center gap-1">@{a.sellerUsername}{a.sellerVerified && <ShieldCheck className="h-3.5 w-3.5 text-[hsl(168_45%_32%)]" />}</dd></div>
              <div><dt className="text-[10px] uppercase tracking-widest text-muted-foreground">Opened at</dt><dd className="tabular">{money(a.startingPriceCents)}</dd></div>
            </dl>
          </div>
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start space-y-5 rise" style={{ animationDelay: "100ms" }}>
          <div>
            <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.25em]">
              {isLive ? <><span className="live-dot" /><span className="text-destructive">Live</span></> : <span className="text-muted-foreground">{a.status.replace("_", " ")}</span>}
              <span className={cn("ml-auto text-[10px]", live ? "text-[hsl(168_45%_32%)]" : "text-muted-foreground")} data-testid="status-ws">{live ? "Synced to server clock" : "Reconnecting"}</span>
            </div>
            <h1 className="font-display mt-3 text-3xl md:text-4xl font-semibold leading-tight" data-testid="text-title">{a.title}</h1>
          </div>

          <div className="rounded-md bg-sidebar p-6 text-sidebar-foreground">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.25em] text-sidebar-foreground/60">
              <span className="flex items-center gap-1.5"><Timer className="h-3 w-3" /> {isLive ? "Closes in" : "Closed"}</span>
              {a.extendedCount > 0 && <span className="text-sidebar-primary">Extended x{a.extendedCount}</span>}
            </div>
            <div className="mt-3 [&_.text-foreground]:text-sidebar-foreground">
              <Countdown endsAt={a.endsAt} size="lg" />
            </div>
            <div className={cn("mt-4 flex items-center gap-2 overflow-hidden rounded-sm bg-sidebar-primary px-3 text-xs font-semibold text-sidebar-primary-foreground transition-all duration-500", extended ? "max-h-12 py-2 opacity-100" : "max-h-0 py-0 opacity-0")} data-testid="status-anti-snipe">
              <Zap className="h-3.5 w-3.5" /> Anti-sniping: late bid pushed the close back 2 minutes.
            </div>
            <div className="mt-2 text-[11px] text-sidebar-foreground/50">Ends {fmtDate(a.endsAt)}. Any bid in the final 2:00 extends the lot.</div>
          </div>

          <div key={flashKey} className={cn("relative rounded-md border border-card-border bg-card p-6", flashKey > 0 && "flash")}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">{a.bidCount ? "Current bid" : "Opening bid"}</div>
                <div className="tabular mt-1 text-4xl font-bold" data-testid="text-current-price">{money(a.currentPriceCents)}</div>
                <div className="mt-1 text-xs text-muted-foreground tabular">{a.bidCount} bids · next {money(a.minNextBidCents)}</div>
              </div>
              <ReserveBadge hasReserve={a.hasReserve} reserveMet={a.reserveMet} />
            </div>
            {a.isHighestBidder && isLive && <div className="mt-4 flex items-center gap-2 rounded-sm bg-[hsl(168_45%_32%/.1)] px-3 py-2 text-sm text-[hsl(168_45%_26%)]" data-testid="status-leading"><Trophy className="h-4 w-4" /> You hold the high bid.</div>}
            {a.currentUserHoldCents > 0 && <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Wallet className="h-3.5 w-3.5" /> {money(a.currentUserHoldCents)} of your credit is held on this lot.</div>}
            {isSeller && a.reservePriceCents != null && <div className="mt-2 text-xs text-muted-foreground">Your hidden reserve: <span className="tabular">{money(a.reservePriceCents)}</span></div>}

            {isLive && !isSeller && (
              <div className="mt-5 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {steps.map((s, i) => (
                    <button key={i} onClick={() => setAmount((s / 100).toFixed(2))} className={cn("tabular rounded-sm border py-2 text-xs transition-colors", cents === s ? "border-primary bg-primary/5 text-primary" : "border-border hover:border-foreground/40")} data-testid={`button-quick-bid-${i}`}>{money(s)}</button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <label className="relative flex-1">
                    <span className="tabular absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                    <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} className="tabular w-full rounded-md border border-input bg-background py-3 pl-7 pr-3 text-lg outline-none focus:border-primary" data-testid="input-bid-amount" />
                  </label>
                  <button onClick={submit} disabled={bid.isPending} className="rounded-md bg-primary px-6 font-semibold text-primary-foreground transition active:scale-[0.97] disabled:opacity-60" data-testid="button-place-bid">
                    {bid.isPending ? "Bidding" : "Place bid"}
                  </button>
                </div>
                <p className="text-[11px] text-muted-foreground">Bids hold credit from your wallet until you are outbid or the lot settles.</p>
              </div>
            )}
            {!isLive && (
              <div className="mt-5 rounded-sm bg-secondary p-3 text-sm" data-testid="text-result">
                {a.status === "settled_sold" ? <>Sold to <b>{a.winnerMaskedUsername}</b> for <span className="tabular">{money(a.currentPriceCents)}</span>.{a.orderId && <Link href="/orders" className="ml-2 font-semibold text-primary">View order</Link>}</> : a.status === "cancelled" ? "This lot was withdrawn by the consignor." : "Closed without meeting reserve."}
              </div>
            )}
            {isSeller && a.canEdit && <Link href="/sell" className="mt-4 inline-block text-sm font-semibold text-primary" data-testid="link-edit">Edit in Seller Studio</Link>}
          </div>

          <div className="rounded-md border border-card-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Bid tape</span>
              <span className="tabular text-xs text-muted-foreground">{a.bids.length}</span>
            </div>
            <ul className="max-h-80 overflow-y-auto divide-y divide-border">
              {a.bids.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted-foreground">No paddles raised yet. Be the first.</li>}
              {a.bids.map((b, i) => (
                <li key={b.id} className={cn("flex items-center gap-3 px-5 py-2.5 text-sm", i === 0 && "rise", b.isCurrentUser && "bg-primary/5")} data-testid={`row-bid-${b.id}`}>
                  <span className={cn("h-1.5 w-1.5 rounded-full", i === 0 ? "bg-primary" : "bg-border")} />
                  <span className="tabular">{b.maskedUsername}{b.isCurrentUser && <span className="ml-1.5 text-[10px] uppercase text-primary">you</span>}</span>
                  {b.triggeredAntiSniping && <span className="rounded-sm bg-accent/25 px-1.5 text-[10px] font-semibold uppercase text-foreground">+2:00</span>}
                  <span className="ml-auto tabular font-semibold">{money(b.amountCents)}</span>
                  <span className="tabular w-16 text-right text-[11px] text-muted-foreground">{new Date(b.createdAt).toLocaleTimeString("en-US", { hour12: false })}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
