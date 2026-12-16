import { Link, useSearch } from "wouter";
import { useGetOrderBySession, getGetOrderBySessionQueryKey } from "@workspace/api-client-react";
import { btnPrimary, btnGhost, ErrorState } from "@/components/layout";
import { OrderDetail } from "@/components/order-detail";

export default function OrderConfirmation() {
  const sessionId = new URLSearchParams(useSearch()).get("sessionId") || "";
  const { data: o, isLoading, isError, refetch } = useGetOrderBySession(sessionId, { query: { enabled: !!sessionId, queryKey: getGetOrderBySessionQueryKey(sessionId), refetchInterval: (q) => (q.state.data?.status === "pending" ? 2500 : false) } });
  if (!sessionId) return <ErrorState message="No order reference in this link." />;
  if (isLoading) return <div className="mx-auto max-w-3xl px-5 pt-24 space-y-4"><div className="h-16 bg-muted animate-pulse" /><div className="h-64 bg-muted animate-pulse" /></div>;
  if (isError || !o) return <ErrorState message="We couldn't find that order yet." onRetry={() => refetch()} />;
  return (
    <div className="mx-auto max-w-3xl px-5 pt-16 md:pt-24">
      <svg viewBox="0 0 80 80" className="w-16 h-16 text-primary rise"><circle cx="40" cy="40" r="36" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="226" strokeDashoffset="226" style={{ animation: "dash 1.2s .2s cubic-bezier(.2,.7,.1,1) forwards" }} /><path d="M26 41l9 9 19-20" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="50" strokeDashoffset="50" style={{ animation: "dash .6s 1.1s ease forwards" }} /><style>{`@keyframes dash{to{stroke-dashoffset:0}}`}</style></svg>
      <p className="eyebrow mt-8">Order {o.orderNumber}</p>
      <h1 className="font-display text-5xl md:text-6xl font-light mt-2 rise">{o.status === "pending" ? "Confirming your payment…" : <>Thank you. <span className="italic">It's yours.</span></>}</h1>
      <p className="mt-4 text-muted-foreground">A receipt is on its way to {o.email}. We wrap and dispatch from Copenhagen within two working days.</p>
      <div className="mt-12"><OrderDetail order={o} /></div>
      <div className="mt-10 flex gap-3 flex-wrap"><Link href="/shop" className={btnPrimary}>Keep browsing</Link><Link href="/account" className={btnGhost}>View in account</Link></div>
    </div>
  );
}
