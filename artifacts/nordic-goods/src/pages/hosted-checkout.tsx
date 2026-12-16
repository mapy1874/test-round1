import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { CreditCard } from "lucide-react";
import { useCompleteTestCheckout, type TestCheckoutInputAction } from "@workspace/api-client-react";
import { Logo, btnPrimary, btnGhost } from "@/components/layout";
import { errMsg, formatMoney, useShop } from "@/lib/store";

export default function HostedCheckout() {
  const qs = new URLSearchParams(useSearch());
  const orderId = Number(qs.get("orderId"));
  const sessionId = qs.get("sessionId") || "";
  const total = Number(qs.get("total") || 0);
  const currency = qs.get("currency") || "EUR";
  const [, setLocation] = useLocation();
  const { invalidateCart } = useShop();
  const complete = useCompleteTestCheckout();
  const [msg, setMsg] = useState("");
  const [pending, setPending] = useState<TestCheckoutInputAction | null>(null);

  const go = (action: TestCheckoutInputAction) => {
    setMsg(""); setPending(action);
    complete.mutate({ data: { orderId, sessionId, action } }, {
      onSuccess: () => {
        invalidateCart();
        if (action === "pay") setLocation(`/order-confirmation?sessionId=${encodeURIComponent(sessionId)}`);
        else setLocation("/cart");
      },
      onError: (e) => { setMsg(errMsg(e)); setPending(null); },
    });
  };

  if (!orderId || !sessionId) return <div className="py-32 text-center font-display text-3xl">This payment link is incomplete.</div>;

  return (
    <div className="min-h-[70dvh] grid place-items-center px-5 py-16">
      <div className="w-full max-w-md bg-card border hairline">
        <div className="p-6 border-b hairline flex justify-between items-center"><Logo /><span className="font-mono text-[10px] uppercase tracking-widest bg-[hsl(32_70%_85%)] text-[hsl(32_70%_25%)] px-2 py-1">Test mode</span></div>
        <div className="p-8">
          <p className="eyebrow">Amount due</p>
          <p className="font-display text-5xl mt-2 tabular-nums" data-testid="text-hosted-total">{formatMoney(total, currency)}</p>
          <p className="text-xs text-muted-foreground mt-1">incl. VAT and shipping · session {sessionId.slice(0, 14)}…</p>
          <div className="mt-8 border hairline p-4 flex items-center gap-3 text-sm bg-background">
            <CreditCard className="h-5 w-5 text-muted-foreground" strokeWidth={1.5} /><span className="font-mono">4242 4242 4242 4242</span><span className="ml-auto text-muted-foreground font-mono">12/29</span>
          </div>
          {msg && <p className="mt-4 text-sm text-destructive">{msg}</p>}
          <button disabled={complete.isPending} onClick={() => go("pay")} className={`${btnPrimary} w-full mt-6`} data-testid="button-test-pay">{pending === "pay" ? "Processing…" : "Pay now"}</button>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button disabled={complete.isPending} onClick={() => go("fail")} className={btnGhost} data-testid="button-test-fail">{pending === "fail" ? "…" : "Simulate failure"}</button>
            <button disabled={complete.isPending} onClick={() => go("cancel")} className={btnGhost} data-testid="button-test-cancel">{pending === "cancel" ? "…" : "Cancel"}</button>
          </div>
          <p className="mt-6 text-[11px] text-muted-foreground leading-relaxed">Failure or cancellation returns you to your cart with every item kept. Cancelling also releases the stock we held for you.</p>
        </div>
      </div>
    </div>
  );
}
