import { useState } from "react";
import { Link, useLocation } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, X } from "lucide-react";
import {
  useUpdateCartItem, useRemoveCartItem, useApplyPromoCode, useRemovePromoCode, useListShippingRates, getListShippingRatesQueryKey,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { PageHead, Empty, ErrorState, btnPrimary, btnGhost, inputCls } from "@/components/layout";
import { errMsg, formatMoney, img, useCart, useShop } from "@/lib/store";

export function Totals({ sub, disc, ship, vat, total, currency, promo, country }: { sub: number; disc: number; ship: number; vat: number; total: number; currency: string; promo?: string | null; country?: string | null }) {
  return (
    <dl className="space-y-2.5 text-sm">
      <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular-nums" data-testid="text-subtotal">{formatMoney(sub, currency)}</dd></div>
      {disc > 0 && <div className="flex justify-between text-primary"><dt>Discount{promo ? ` · ${promo}` : ""}</dt><dd className="tabular-nums" data-testid="text-discount">−{formatMoney(disc, currency)}</dd></div>}
      <div className="flex justify-between"><dt className="text-muted-foreground">Shipping{country ? ` to ${country}` : ""}</dt><dd className="tabular-nums" data-testid="text-shipping">{ship === 0 ? "Complimentary" : formatMoney(ship, currency)}</dd></div>
      <div className="flex justify-between pt-4 mt-2 border-t hairline items-baseline"><dt className="font-medium">Total</dt><dd className="font-display text-3xl tabular-nums" data-testid="text-total">{formatMoney(total, currency)}</dd></div>
      <p className="text-xs text-muted-foreground text-right">Includes {formatMoney(vat, currency)} VAT</p>
    </dl>
  );
}

export default function CartPage() {
  const { currency, country, setCountry, invalidateCart, pulseCart } = useShop();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const cart = useCart();
  const rates = useListShippingRates({ query: { queryKey: getListShippingRatesQueryKey() } });
  const upd = useUpdateCartItem();
  const rem = useRemoveCartItem();
  const apply = useApplyPromoCode();
  const removePromo = useRemovePromoCode();
  const [code, setCode] = useState("");
  const opts = { onSuccess: () => { invalidateCart(); pulseCart(); }, onError: (e: unknown) => toast({ title: "Cart not updated", description: errMsg(e), variant: "destructive" }) };

  const c = cart.data;
  return (
    <div>
      <PageHead eyebrow={`Your cart · ${c?.itemCount ?? 0} items`} title={<>The <span className="italic">shortlist</span></>} />
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 mt-10">
        {cart.isError ? <ErrorState message="Your cart didn't load." onRetry={() => cart.refetch()} /> :
          cart.isLoading ? <div className="grid lg:grid-cols-12 gap-10"><div className="lg:col-span-8 space-y-4">{[0, 1].map((i) => <div key={i} className="h-36 bg-muted animate-pulse" />)}</div><div className="lg:col-span-4 h-80 bg-muted animate-pulse" /></div> :
          !c || c.items.length === 0 ? (
            <Empty title="Nothing on the shortlist yet" body="Your cart is kept for 30 days, on any device you sign in from." action={<Link href="/shop" className={btnPrimary}>Browse the catalogue</Link>} />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
              <ul className="lg:col-span-8 border-t hairline">
                <AnimatePresence initial={false}>
                  {c.items.map((it) => (
                    <motion.li key={it.variantId} layout exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.35 }} className="py-6 border-b hairline grid grid-cols-[96px_1fr] md:grid-cols-[128px_1fr_auto] gap-5" data-testid={`row-cart-${it.variantId}`}>
                      <Link href={`/product/${it.productSlug}`} className="block aspect-[4/5] bg-muted overflow-hidden"><img src={img(it.image)} alt={it.productName} className="h-full w-full object-cover" /></Link>
                      <div>
                        <Link href={`/product/${it.productSlug}`} className="font-display text-2xl link-u">{it.productName}</Link>
                        <p className="text-sm text-muted-foreground mt-1">{[it.variantName, it.size, it.color].filter(Boolean).join(" · ")}</p>
                        <p className="font-mono text-[11px] text-muted-foreground mt-1">SKU {it.sku}</p>
                        {it.outOfStock && <p className="mt-2 text-xs text-destructive" data-testid={`status-oos-${it.variantId}`}>Sold out since you added it — remove to continue.</p>}
                        {!it.outOfStock && it.insufficientStock && <p className="mt-2 text-xs text-destructive" data-testid={`status-insufficient-${it.variantId}`}>Only {it.availableStock} available — please reduce quantity.</p>}
                        <div className="mt-4 flex items-center gap-4">
                          <div className="flex items-center border hairline h-9">
                            <button disabled={upd.isPending} onClick={() => upd.mutate({ variantId: it.variantId, data: { quantity: it.quantity - 1 } }, opts)} className="w-9 h-full grid place-items-center hover:bg-muted" data-testid={`button-dec-${it.variantId}`}><Minus className="h-3 w-3" /></button>
                            <span className="w-8 text-center text-sm tabular-nums">{it.quantity}</span>
                            <button disabled={upd.isPending || it.quantity >= it.availableStock} onClick={() => upd.mutate({ variantId: it.variantId, data: { quantity: it.quantity + 1 } }, opts)} className="w-9 h-full grid place-items-center hover:bg-muted disabled:opacity-30" data-testid={`button-inc-${it.variantId}`}><Plus className="h-3 w-3" /></button>
                          </div>
                          <button onClick={() => rem.mutate({ variantId: it.variantId }, opts)} className="text-xs text-muted-foreground link-u flex items-center gap-1" data-testid={`button-remove-${it.variantId}`}><X className="h-3 w-3" />Remove</button>
                        </div>
                      </div>
                      <p className="col-start-2 md:col-start-auto tabular-nums md:text-right">{formatMoney(it.lineTotalCents, c.currency)}<span className="block text-xs text-muted-foreground">{formatMoney(it.unitPriceCents, c.currency)} each</span></p>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <aside className="lg:col-span-4 lg:sticky lg:top-24 self-start bg-card border hairline p-6 md:p-8">
                <p className="eyebrow mb-4">Summary · {currency}</p>
                <label className="block text-xs text-muted-foreground mb-1.5">Ship to</label>
                <select value={country} onChange={(e) => setCountry(e.target.value)} className={inputCls} data-testid="select-country">
                  <option value="">Select country</option>
                  {rates.data?.filter((r) => r.active).map((r) => <option key={r.id} value={r.countryCode}>{r.countryName} · {r.estimatedDays}</option>)}
                </select>
                <div className="mt-5">
                  {c.promoCode ? (
                    <div className="flex items-center justify-between bg-muted px-3 py-2.5 text-sm">
                      <span className="font-mono">{c.promoCode}</span>
                      <button onClick={() => removePromo.mutate(undefined, opts)} className="text-xs link-u" data-testid="button-remove-promo">Remove</button>
                    </div>
                  ) : (
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) apply.mutate({ data: { code: code.trim(), currency } }, { ...opts, onSuccess: () => { opts.onSuccess(); setCode(""); toast({ title: "Code applied" }); } }); }}>
                      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Promo code" className={`${inputCls} font-mono`} data-testid="input-promo" />
                      <button disabled={apply.isPending} className={btnGhost} data-testid="button-apply-promo">Apply</button>
                    </form>
                  )}
                </div>
                <div className="mt-6"><Totals sub={c.subtotalCents} disc={c.discountCents} ship={c.shippingCents} vat={c.includedVatCents} total={c.totalCents} currency={c.currency} promo={c.promoCode} country={c.countryCode} /></div>
                {c.hasStockIssues && <p className="mt-4 text-xs text-destructive">Resolve the stock notes above to continue.</p>}
                <button disabled={c.hasStockIssues || !country} onClick={() => setLocation("/checkout")} className={`${btnPrimary} w-full mt-6`} data-testid="button-checkout">{!country ? "Choose a country first" : "Proceed to checkout"}</button>
                <p className="mt-3 text-[11px] text-muted-foreground text-center">14-day right of withdrawal · Secure payment via Stripe</p>
              </aside>
            </div>
          )}
      </div>
    </div>
  );
}
