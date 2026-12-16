import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useUser } from "@clerk/react";
import { Lock } from "lucide-react";
import {
  useCreateCheckoutSession, useListShippingRates, getListShippingRatesQueryKey, useListAddresses, getListAddressesQueryKey,
} from "@workspace/api-client-react";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHead, Empty, btnPrimary, inputCls } from "@/components/layout";
import { Totals } from "@/pages/cart";
import { errMsg, img, formatMoney, useCart, useShop } from "@/lib/store";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function Checkout() {
  const { currency, country, setCountry } = useShop();
  const { user, isSignedIn } = useUser();
  const [, setLocation] = useLocation();
  const cart = useCart();
  const rates = useListShippingRates({ query: { queryKey: getListShippingRatesQueryKey() } });
  const addresses = useListAddresses({ query: { enabled: !!isSignedIn, queryKey: getListAddressesQueryKey() } });
  const create = useCreateCheckoutSession();
  const [email, setEmail] = useState("");
  const [a, setA] = useState({ fullName: "", line1: "", line2: "", postalCode: "", city: "" });
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState("");
  const prefilled = useRef(false);

  useEffect(() => { if (user && !email) setEmail(user.primaryEmailAddress?.emailAddress ?? ""); }, [user, email]);
  useEffect(() => {
    if (addresses.data && !prefilled.current) {
      prefilled.current = true;
      const d = addresses.data.find((x) => x.isDefault) ?? addresses.data[0];
      if (d) applyAddr(d.id);
    }
  }, [addresses.data]);

  function applyAddr(id: number) {
    const d = addresses.data?.find((x) => x.id === id);
    if (!d) return;
    setA({ fullName: d.fullName, line1: d.line1, line2: d.line2 ?? "", postalCode: d.postalCode, city: d.city });
    if (rates.data?.some((r) => r.countryCode === d.countryCode && r.active) || !rates.data) setCountry(d.countryCode);
  }

  const c = cart.data;
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (!terms) { setError("Please accept the terms and withdrawal policy."); return; }
    create.mutate({ data: { currency, email, termsAccepted: terms, promoCode: c?.promoCode ?? null, shippingAddress: { ...a, line2: a.line2 || null, countryCode: country } } }, {
      onSuccess: (r) => {
        if (/^https?:/.test(r.checkoutUrl) && !r.checkoutUrl.startsWith(window.location.origin)) { window.location.href = r.checkoutUrl; return; }
        let path = r.checkoutUrl.replace(window.location.origin, "");
        if (base && path.startsWith(base)) path = path.slice(base.length) || "/";
        setLocation(path);
      },
      onError: (e) => setError(errMsg(e, "Checkout could not start.")),
    });
  };

  if (cart.isLoading) return <div className="mx-auto max-w-[1400px] px-5 md:px-10 pt-20"><div className="h-96 bg-muted animate-pulse" /></div>;
  if (!c || c.items.length === 0) return <Empty title="Nothing to check out" body="Your cart is empty — add a piece first." action={<Link href="/shop" className={btnPrimary}>Browse</Link>} />;

  const field = (k: keyof typeof a, label: string, req = true, cls = "") => (
    <label className={`block ${cls}`}><span className="text-xs text-muted-foreground">{label}{!req && " (optional)"}</span>
      <input required={req} minLength={req ? 2 : undefined} value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} className={`${inputCls} mt-1`} data-testid={`input-${k}`} /></label>
  );

  return (
    <div>
      <PageHead eyebrow="Checkout · Step 1 of 2" title={<>Where should it <span className="italic">live?</span></>} />
      <form onSubmit={submit} className="mx-auto max-w-[1400px] px-5 md:px-10 mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
        <div className="lg:col-span-7 space-y-10">
          <section>
            <p className="eyebrow mb-4">01 — Contact</p>
            <label className="block"><span className="text-xs text-muted-foreground">Email for receipt and tracking</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputCls} mt-1`} data-testid="input-email" /></label>
            {!isSignedIn && <p className="text-xs text-muted-foreground mt-2">Checking out as a guest. <Link href="/sign-in" className="link-u text-foreground">Sign in</Link> to use saved addresses.</p>}
          </section>
          <section>
            <p className="eyebrow mb-4">02 — Shipping address</p>
            {isSignedIn && addresses.data && addresses.data.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-5">
                {addresses.data.map((ad) => (
                  <button type="button" key={ad.id} onClick={() => applyAddr(ad.id)} className="text-left border hairline px-4 py-3 text-xs hover:border-foreground transition-colors" data-testid={`button-saved-address-${ad.id}`}>
                    <span className="font-medium block text-sm">{ad.label}</span>{ad.line1}, {ad.city} {ad.countryCode}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              {field("fullName", "Full name", true, "col-span-2")}
              {field("line1", "Street and number", true, "col-span-2")}
              {field("line2", "Apartment, floor", false, "col-span-2")}
              {field("postalCode", "Postal code")}
              {field("city", "City")}
              <label className="col-span-2 block"><span className="text-xs text-muted-foreground">Country</span>
                <select required value={country} onChange={(e) => setCountry(e.target.value)} className={`${inputCls} mt-1`} data-testid="select-checkout-country">
                  <option value="">Select</option>
                  {rates.data?.filter((r) => r.active).map((r) => <option key={r.id} value={r.countryCode}>{r.countryName}</option>)}
                </select></label>
            </div>
          </section>
          <section>
            <p className="eyebrow mb-4">03 — Agreement</p>
            <label className="flex gap-3 items-start text-sm cursor-pointer">
              <Checkbox checked={terms} onCheckedChange={(v) => setTerms(v === true)} className="mt-0.5 rounded-none" data-testid="checkbox-terms" />
              <span>I accept the <Link href="/legal/terms" className="link-u text-primary">Terms & Conditions</Link> and have read the <Link href="/legal/returns" className="link-u text-primary">14-day withdrawal policy</Link> and <Link href="/legal/privacy" className="link-u text-primary">Privacy Policy</Link>.</span>
            </label>
          </section>
        </div>
        <aside className="lg:col-span-5 lg:sticky lg:top-24 self-start bg-card border hairline p-6 md:p-8">
          <p className="eyebrow mb-5">Your order</p>
          <ul className="space-y-3 mb-6">
            {c.items.map((it) => (
              <li key={it.variantId} className="flex gap-3 items-center text-sm">
                <div className="relative"><img src={img(it.image)} alt="" className="h-14 w-12 object-cover bg-muted" /><span className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-secondary text-secondary-foreground text-[10px] grid place-items-center">{it.quantity}</span></div>
                <span className="flex-1">{it.productName}<span className="block text-xs text-muted-foreground">{it.variantName}</span></span>
                <span className="tabular-nums">{formatMoney(it.lineTotalCents, c.currency)}</span>
              </li>
            ))}
          </ul>
          <Totals sub={c.subtotalCents} disc={c.discountCents} ship={c.shippingCents} vat={c.includedVatCents} total={c.totalCents} currency={c.currency} promo={c.promoCode} country={c.countryCode} />
          {error && <p className="mt-4 text-sm text-destructive" data-testid="text-checkout-error">{error}</p>}
          <button disabled={create.isPending || c.hasStockIssues || !country} className={`${btnPrimary} w-full mt-6`} data-testid="button-pay">
            <Lock className="h-3.5 w-3.5" />{create.isPending ? "Reserving your pieces…" : `Pay ${formatMoney(c.totalCents, c.currency)}`}
          </button>
          <p className="mt-3 text-[11px] text-muted-foreground text-center">Total shown includes VAT and shipping. Stock is held for 30 minutes.</p>
        </aside>
      </form>
    </div>
  );
}
