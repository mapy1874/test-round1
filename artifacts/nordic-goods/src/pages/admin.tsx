import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ShieldCheck, Lock, Plus, Pencil, Trash2, Upload, X } from "lucide-react";
import {
  useGetAdmin2faStatus, getGetAdmin2faStatusQueryKey, useSetupAdmin2fa, useVerifyAdmin2fa,
  useGetAdminDashboard, getGetAdminDashboardQueryKey,
  useAdminListProducts, getAdminListProductsQueryKey, useAdminCreateProduct, useAdminUpdateProduct, useAdminDeleteProduct,
  useAdminCreateVariant, useAdminUpdateVariant, useAdminDeleteVariant,
  useAdminListPromos, getAdminListPromosQueryKey, useAdminCreatePromo, useAdminUpdatePromo, useAdminDeletePromo,
  useAdminListShippingRates, getAdminListShippingRatesQueryKey, useAdminCreateShippingRate, useAdminUpdateShippingRate, useAdminDeleteShippingRate,
  useAdminListOrders, getAdminListOrdersQueryKey, useAdminUpdateOrder, useAdminRefundOrder,
  useAdminListAuditLogs, getAdminListAuditLogsQueryKey, useListCategories,
  type Admin2faSetupResult, type Product, type ProductVariant, type PromoCode, type ShippingRate, type Order, type OrderStatus, type Currency,
} from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Logo, ErrorState, Empty, btnPrimary, btnGhost, inputCls } from "@/components/layout";
import { OrderDetail, StatusPill } from "@/components/order-detail";
import { errMsg, formatMoney, img } from "@/lib/store";

const toCents = (s: string) => Math.round(Number(s.replace(",", ".")) * 100);
const fromCents = (n?: number | null) => (n == null ? "" : (n / 100).toFixed(2));
const nn = (s: string) => (s.trim() === "" ? null : s);

function useInv() {
  const qc = useQueryClient();
  return (...keys: (readonly unknown[])[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));
}

function F({ label, children, cls = "" }: { label: string; children: ReactNode; cls?: string }) {
  return <label className={`block ${cls}`}><span className="text-[11px] text-muted-foreground uppercase tracking-wider">{label}</span><div className="mt-1">{children}</div></label>;
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-none bg-background max-w-2xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle className="font-display text-3xl font-light">{title}</DialogTitle></DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- 2FA gate ---------------- */
function TwoFactor({ configured }: { configured: boolean }) {
  const qc = useQueryClient();
  const setup = useSetupAdmin2fa();
  const verify = useVerifyAdmin2fa();
  const [secret, setSecret] = useState<Admin2faSetupResult | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="min-h-[80dvh] grid place-items-center px-5 py-16">
      <div className="w-full max-w-md bg-card border hairline p-8 rise">
        <ShieldCheck className="h-8 w-8 text-primary" strokeWidth={1.25} />
        <p className="eyebrow mt-5">Studio admin · mandatory</p>
        <h1 className="font-display text-4xl font-light mt-2">{configured ? "Verify it's you" : "Set up two-factor"}</h1>
        <p className="text-sm text-muted-foreground mt-3">Every admin session needs a 6-digit code from an authenticator app (1Password, Aegis, Google Authenticator).</p>
        {!configured && !secret && (
          <button onClick={() => setup.mutate(undefined, { onSuccess: setSecret, onError: (e) => setErr(errMsg(e)) })} disabled={setup.isPending} className={`${btnPrimary} w-full mt-6`} data-testid="button-setup-2fa">{setup.isPending ? "Generating…" : "Generate secret"}</button>
        )}
        {secret && (
          <div className="mt-6 space-y-3">
            <p className="eyebrow">Secret key</p>
            <p className="font-mono text-sm break-all bg-background border hairline p-3 select-all" data-testid="text-2fa-secret">{secret.secret}</p>
            <a href={secret.otpauthUri} className="text-xs link-u text-primary">Open in authenticator app</a>
            <p className="font-mono text-[10px] text-muted-foreground break-all">{secret.otpauthUri}</p>
          </div>
        )}
        {(configured || secret) && (
          <form className="mt-6" onSubmit={(e) => { e.preventDefault(); setErr(""); verify.mutate({ data: { code } }, { onSuccess: () => qc.invalidateQueries({ queryKey: getGetAdmin2faStatusQueryKey() }), onError: (er) => setErr(errMsg(er, "Invalid code")) }); }}>
            <input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" className={`${inputCls} h-14 text-center font-mono text-2xl tracking-[0.5em]`} data-testid="input-2fa-code" />
            <button disabled={code.length !== 6 || verify.isPending} className={`${btnPrimary} w-full mt-3`} data-testid="button-verify-2fa">{verify.isPending ? "Verifying…" : "Verify and enter"}</button>
          </form>
        )}
        {err && <p className="mt-4 text-sm text-destructive" data-testid="text-2fa-error">{err}</p>}
      </div>
    </div>
  );
}

/* ---------------- Dashboard ---------------- */
function Dashboard() {
  const { data, isLoading, isError, refetch } = useGetAdminDashboard({ query: { queryKey: getGetAdminDashboardQueryKey() } });
  if (isLoading) return <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-28 bg-muted animate-pulse" />)}</div>;
  if (isError || !data) return <ErrorState message="Dashboard unavailable." onRetry={() => refetch()} />;
  const stats: [string, string][] = [["Revenue EUR", formatMoney(data.revenueEurCents, "EUR")], ["Revenue CHF", formatMoney(data.revenueChfCents, "CHF")], ["Orders", String(data.totalOrders)], ["Awaiting dispatch", String(data.paidOrders)]];
  return (
    <div className="space-y-10">
      <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-l hairline">
        {stats.map(([l, v], i) => <div key={l} className="border-r border-b hairline p-5 rise" style={{ animationDelay: `${i * 60}ms` }}><p className="eyebrow">{l}</p><p className="font-display text-3xl mt-3 tabular-nums" data-testid={`stat-${i}`}>{v}</p></div>)}
      </div>
      <div className="flex gap-6 text-sm"><span>Pending <b className="font-mono">{data.pendingOrders}</b></span><span>Paid <b className="font-mono">{data.paidOrders}</b></span><span>Shipped <b className="font-mono">{data.shippedOrders}</b></span></div>
      <div className="grid lg:grid-cols-2 gap-8">
        <div>
          <p className="eyebrow mb-3">Low stock</p>
          {data.lowStockVariants.length === 0 ? <p className="text-sm text-muted-foreground">Every shelf is full.</p> : (
            <ul className="border-t hairline">{data.lowStockVariants.map((v) => <li key={v.id} className="flex justify-between py-2.5 border-b hairline text-sm"><span>{v.name} <span className="font-mono text-xs text-muted-foreground">{v.sku}</span></span><span className={`font-mono ${v.availableStock === 0 ? "text-destructive" : "text-primary"}`}>{v.availableStock}</span></li>)}</ul>
          )}
        </div>
        <div>
          <p className="eyebrow mb-3">Recent orders</p>
          <ul className="border-t hairline">{data.recentOrders.map((o) => <li key={o.id} className="flex justify-between items-center py-2.5 border-b hairline text-sm gap-2"><span className="font-mono">{o.orderNumber}</span><StatusPill status={o.status} /><span className="tabular-nums">{formatMoney(o.totalCents, o.currency)}</span></li>)}</ul>
        </div>
      </div>
      <div>
        <p className="eyebrow mb-3">Latest admin activity</p>
        <AuditList entries={data.recentAuditLogs} />
      </div>
    </div>
  );
}

/* ---------------- Products ---------------- */
function ImageUploader({ images, onChange }: { images: string[]; onChange: (i: string[]) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", file);
      const r = await fetch("/api/admin/upload-image", { method: "POST", body: fd, credentials: "include" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Upload failed (${r.status})`);
      const url = j.url || j.path || j.imageUrl;
      if (url) onChange([...images, url]);
    } catch (e) { toast({ title: "Upload failed", description: errMsg(e), variant: "destructive" }); }
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap gap-2">
      {images.map((s, i) => (
        <div key={s + i} className="relative h-20 w-16 bg-muted group">
          <img src={img(s)} alt="" className="h-full w-full object-cover" />
          <button type="button" onClick={() => onChange(images.filter((_, j) => j !== i))} className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-foreground text-background grid place-items-center opacity-0 group-hover:opacity-100"><X className="h-3 w-3" /></button>
        </div>
      ))}
      <label className="h-20 w-16 border border-dashed border-input grid place-items-center cursor-pointer hover:border-foreground text-muted-foreground" data-testid="input-image-upload">
        {busy ? <span className="text-[10px]">…</span> : <Upload className="h-4 w-4" />}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      </label>
    </div>
  );
}

function ProductForm({ p, onDone }: { p: Product | null; onDone: () => void }) {
  const inv = useInv(); const { toast } = useToast();
  const { data: cats } = useListCategories();
  const create = useAdminCreateProduct(); const update = useAdminUpdateProduct();
  const [f, setF] = useState({ name: p?.name ?? "", slug: p?.slug ?? "", description: p?.description ?? "", materials: p?.materials ?? "", dimensions: p?.dimensions ?? "", careInstructions: p?.careInstructions ?? "", categoryId: p?.categoryId ?? 0, images: p?.images ?? [], active: p?.active ?? true, featured: p?.featured ?? false });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...f, categoryId: Number(f.categoryId), materials: nn(f.materials), dimensions: nn(f.dimensions), careInstructions: nn(f.careInstructions) };
    const o = { onSuccess: () => { inv(getAdminListProductsQueryKey(), ["/api/products"]); onDone(); }, onError: (er: unknown) => toast({ title: "Not saved", description: errMsg(er), variant: "destructive" }) };
    if (p) update.mutate({ id: p.id, data: body }, o); else create.mutate({ data: body }, o);
  };
  const t = (k: "name" | "slug" | "materials" | "dimensions" | "careInstructions", l: string, req = false) => <F label={l}><input required={req} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value, ...(k === "name" && !p ? { slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") } : {}) })} className={inputCls} data-testid={`input-product-${k}`} /></F>;
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-4">
      {t("name", "Name", true)}{t("slug", "Slug", true)}
      <F label="Description" cls="col-span-2"><textarea required rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={`${inputCls} h-auto py-2`} data-testid="input-product-description" /></F>
      {t("materials", "Materials")}{t("dimensions", "Dimensions")}
      <div className="col-span-2">{t("careInstructions", "Care")}</div>
      <F label="Category"><select required value={f.categoryId || ""} onChange={(e) => setF({ ...f, categoryId: Number(e.target.value) })} className={inputCls} data-testid="select-product-category"><option value="">Select</option>{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></F>
      <div className="flex items-end gap-6 pb-2 text-sm"><label className="flex items-center gap-2"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} />Active</label><label className="flex items-center gap-2"><Switch checked={f.featured} onCheckedChange={(v) => setF({ ...f, featured: v })} />Featured</label></div>
      <F label="Images" cls="col-span-2"><ImageUploader images={f.images} onChange={(images) => setF({ ...f, images })} /></F>
      <button disabled={create.isPending || update.isPending} className={`${btnPrimary} col-span-2`} data-testid="button-save-product">Save product</button>
    </form>
  );
}

function VariantForm({ productId, v, onDone }: { productId: number; v: ProductVariant | null; onDone: () => void }) {
  const inv = useInv(); const { toast } = useToast();
  const create = useAdminCreateVariant(); const update = useAdminUpdateVariant();
  const [f, setF] = useState({ sku: v?.sku ?? "", name: v?.name ?? "", size: v?.size ?? "", color: v?.color ?? "", colorHex: v?.colorHex ?? "", eur: fromCents(v?.priceEurCents), chf: fromCents(v?.priceChfCents), stock: String(v?.stockCount ?? 0) });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { sku: f.sku, name: f.name, size: nn(f.size), color: nn(f.color), colorHex: nn(f.colorHex), priceEurCents: toCents(f.eur), priceChfCents: toCents(f.chf), stockCount: Number(f.stock) };
    const o = { onSuccess: () => { inv(getAdminListProductsQueryKey(), ["/api/products"]); onDone(); }, onError: (er: unknown) => toast({ title: "Variant not saved", description: errMsg(er), variant: "destructive" }) };
    if (v) update.mutate({ id: v.id, data: body }, o); else create.mutate({ productId, data: body }, o);
  };
  const i = (k: keyof typeof f, l: string, req = false, type = "text") => <F label={l}><input type={type} step="0.01" required={req} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inputCls} data-testid={`input-variant-${k}`} /></F>;
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-4">
      {i("sku", "SKU", true)}{i("name", "Name", true)}{i("size", "Size")}{i("color", "Colour")}{i("colorHex", "Colour hex (#a1b2c3)")}{i("stock", "Stock count", true, "number")}{i("eur", "Price EUR (incl. VAT)", true, "number")}{i("chf", "Price CHF (incl. VAT)", true, "number")}
      <button disabled={create.isPending || update.isPending} className={`${btnPrimary} col-span-2`} data-testid="button-save-variant">Save variant</button>
    </form>
  );
}

function Products() {
  const inv = useInv(); const { toast } = useToast();
  const { data, isLoading, isError, refetch } = useAdminListProducts({ query: { queryKey: getAdminListProductsQueryKey() } });
  const del = useAdminDeleteProduct(); const delV = useAdminDeleteVariant();
  const [edit, setEdit] = useState<Product | null | "new">(null);
  const [variant, setVariant] = useState<{ pid: number; v: ProductVariant | null } | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const onErr = (e: unknown) => toast({ title: "Failed", description: errMsg(e), variant: "destructive" });
  return (
    <div>
      <div className="flex justify-end mb-4"><button onClick={() => setEdit("new")} className={btnGhost} data-testid="button-new-product"><Plus className="h-4 w-4" />New product</button></div>
      {isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 bg-muted animate-pulse" />)}</div> : isError ? <ErrorState message="Products didn't load." onRetry={() => refetch()} /> : !data?.length ? <Empty title="No products" body="Create the first piece." /> : (
        <ul className="border-t hairline">
          {data.map((p) => (
            <li key={p.id} className="border-b hairline" data-testid={`row-admin-product-${p.id}`}>
              <div className="flex items-center gap-4 py-3">
                <img src={img(p.images[0])} alt="" className="h-14 w-11 object-cover bg-muted" />
                <button onClick={() => setExpanded(expanded === p.id ? null : p.id)} className="flex-1 text-left">
                  <p className="font-medium text-sm">{p.name} {!p.active && <span className="eyebrow ml-2">Hidden</span>}{p.featured && <span className="eyebrow ml-2 !text-primary">Featured</span>}</p>
                  <p className="text-xs text-muted-foreground">{p.categoryName} · {p.variants.length} variants · {p.variants.reduce((a, v) => a + v.availableStock, 0)} available</p>
                </button>
                <button onClick={() => setEdit(p)} className="p-2 hover:bg-muted" data-testid={`button-edit-product-${p.id}`}><Pencil className="h-4 w-4" /></button>
                <button onClick={() => confirm(`Delete ${p.name}?`) && del.mutate({ id: p.id }, { onSuccess: () => inv(getAdminListProductsQueryKey()), onError: onErr })} className="p-2 hover:bg-muted text-destructive" data-testid={`button-delete-product-${p.id}`}><Trash2 className="h-4 w-4" /></button>
              </div>
              {expanded === p.id && (
                <div className="pl-[60px] pb-4">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left eyebrow"><th className="py-1 font-normal">SKU</th><th className="font-normal">Variant</th><th className="font-normal text-right">EUR</th><th className="font-normal text-right">CHF</th><th className="font-normal text-right">Stock / res.</th><th /></tr></thead>
                    <tbody>{p.variants.map((v) => (
                      <tr key={v.id} className="border-t hairline"><td className="py-2 font-mono text-xs">{v.sku}</td><td>{v.name}</td><td className="text-right tabular-nums">{fromCents(v.priceEurCents)}</td><td className="text-right tabular-nums">{fromCents(v.priceChfCents)}</td><td className="text-right font-mono">{v.stockCount} / {v.reservedCount}</td>
                        <td className="text-right whitespace-nowrap"><button onClick={() => setVariant({ pid: p.id, v })} className="p-1.5 hover:bg-muted" data-testid={`button-edit-variant-${v.id}`}><Pencil className="h-3.5 w-3.5" /></button><button onClick={() => confirm(`Delete ${v.sku}?`) && delV.mutate({ id: v.id }, { onSuccess: () => inv(getAdminListProductsQueryKey()), onError: onErr })} className="p-1.5 hover:bg-muted text-destructive" data-testid={`button-delete-variant-${v.id}`}><Trash2 className="h-3.5 w-3.5" /></button></td></tr>
                    ))}</tbody>
                  </table>
                  <button onClick={() => setVariant({ pid: p.id, v: null })} className="mt-2 text-xs link-u" data-testid={`button-add-variant-${p.id}`}>+ Add variant</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "New product" : "Edit product"}>{edit !== null && <ProductForm key={edit === "new" ? "new" : edit.id} p={edit === "new" ? null : edit} onDone={() => setEdit(null)} />}</Sheet>
      <Sheet open={!!variant} onClose={() => setVariant(null)} title={variant?.v ? "Edit variant" : "New variant"}>{variant && <VariantForm productId={variant.pid} v={variant.v} onDone={() => setVariant(null)} />}</Sheet>
    </div>
  );
}

/* ---------------- Promos ---------------- */
function PromoForm({ p, onDone }: { p: PromoCode | null; onDone: () => void }) {
  const inv = useInv(); const { toast } = useToast();
  const create = useAdminCreatePromo(); const update = useAdminUpdatePromo();
  const [f, setF] = useState({ code: p?.code ?? "", discountType: p?.discountType ?? "percentage", value: String(p?.value ?? ""), valueChf: p?.valueChf != null ? String(p.valueChf) : "", minEur: fromCents(p?.minSpendEurCents ?? 0), minChf: fromCents(p?.minSpendChfCents ?? 0), maxTotal: p?.maxUsesTotal != null ? String(p.maxUsesTotal) : "", maxPer: p?.maxUsesPerCustomer != null ? String(p.maxUsesPerCustomer) : "", startsAt: p?.startsAt?.slice(0, 10) ?? "", endsAt: p?.endsAt?.slice(0, 10) ?? "", active: p?.active ?? true });
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { code: f.code.toUpperCase(), discountType: f.discountType as "percentage" | "fixed_eur_chf", value: Number(f.value), valueChf: num(f.valueChf), minSpendEurCents: toCents(f.minEur || "0"), minSpendChfCents: toCents(f.minChf || "0"), maxUsesTotal: num(f.maxTotal), maxUsesPerCustomer: num(f.maxPer), startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : null, endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null, active: f.active };
    const o = { onSuccess: () => { inv(getAdminListPromosQueryKey()); onDone(); }, onError: (er: unknown) => toast({ title: "Promo not saved", description: errMsg(er), variant: "destructive" }) };
    if (p) update.mutate({ id: p.id, data: body }, o); else create.mutate({ data: body }, o);
  };
  const i = (k: Exclude<keyof typeof f, "active" | "discountType">, l: string, type = "text") => <F label={l}><input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inputCls} data-testid={`input-promo-${k}`} /></F>;
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-4">
      {i("code", "Code")}
      <F label="Type"><select value={f.discountType} onChange={(e) => setF({ ...f, discountType: e.target.value as typeof f.discountType })} className={inputCls} data-testid="select-promo-type"><option value="percentage">Percentage</option><option value="fixed_eur_chf">Fixed EUR/CHF (cents)</option></select></F>
      {i("value", f.discountType === "percentage" ? "Percent off" : "EUR amount (cents)", "number")}{i("valueChf", "CHF amount (cents, optional)", "number")}
      {i("minEur", "Min spend EUR")}{i("minChf", "Min spend CHF")}{i("maxTotal", "Max uses total", "number")}{i("maxPer", "Max per customer", "number")}{i("startsAt", "Starts", "date")}{i("endsAt", "Ends", "date")}
      <label className="flex items-center gap-2 text-sm col-span-2"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} />Active</label>
      <button disabled={create.isPending || update.isPending} className={`${btnPrimary} col-span-2`} data-testid="button-save-promo">Save promo</button>
    </form>
  );
}

function Promos() {
  const inv = useInv(); const { toast } = useToast();
  const { data, isLoading, isError, refetch } = useAdminListPromos({ query: { queryKey: getAdminListPromosQueryKey() } });
  const del = useAdminDeletePromo();
  const [edit, setEdit] = useState<PromoCode | null | "new">(null);
  return (
    <div>
      <div className="flex justify-end mb-4"><button onClick={() => setEdit("new")} className={btnGhost} data-testid="button-new-promo"><Plus className="h-4 w-4" />New code</button></div>
      {isLoading ? <div className="h-40 bg-muted animate-pulse" /> : isError ? <ErrorState message="Promos didn't load." onRetry={() => refetch()} /> : !data?.length ? <Empty title="No promo codes" body="Create one for the next newsletter." /> : (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="text-left eyebrow border-b hairline"><th className="py-2 font-normal">Code</th><th className="font-normal">Discount</th><th className="font-normal">Min spend</th><th className="font-normal">Used</th><th className="font-normal">Window</th><th className="font-normal">Status</th><th /></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.id} className="border-b hairline" data-testid={`row-promo-${p.id}`}>
              <td className="py-3 font-mono">{p.code}</td>
              <td>{p.discountType === "percentage" ? `${p.value}%` : `${formatMoney(p.value, "EUR")} / ${formatMoney(p.valueChf ?? p.value, "CHF")}`}</td>
              <td className="text-xs">{formatMoney(p.minSpendEurCents, "EUR")}</td>
              <td className="font-mono">{p.usedCount}{p.maxUsesTotal ? `/${p.maxUsesTotal}` : ""}</td>
              <td className="text-xs text-muted-foreground">{p.startsAt ? format(new Date(p.startsAt), "d MMM") : "—"} → {p.endsAt ? format(new Date(p.endsAt), "d MMM yy") : "open"}</td>
              <td>{p.active ? <span className="text-[hsl(150_35%_30%)]">Active</span> : <span className="text-muted-foreground">Paused</span>}</td>
              <td className="text-right whitespace-nowrap"><button onClick={() => setEdit(p)} className="p-1.5 hover:bg-muted" data-testid={`button-edit-promo-${p.id}`}><Pencil className="h-3.5 w-3.5" /></button><button onClick={() => confirm(`Delete ${p.code}?`) && del.mutate({ id: p.id }, { onSuccess: () => inv(getAdminListPromosQueryKey()), onError: (e) => toast({ title: "Failed", description: errMsg(e), variant: "destructive" }) })} className="p-1.5 hover:bg-muted text-destructive" data-testid={`button-delete-promo-${p.id}`}><Trash2 className="h-3.5 w-3.5" /></button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "New promo code" : "Edit promo code"}>{edit !== null && <PromoForm p={edit === "new" ? null : edit} onDone={() => setEdit(null)} />}</Sheet>
    </div>
  );
}

/* ---------------- Shipping ---------------- */
function RateForm({ r, onDone }: { r: ShippingRate | null; onDone: () => void }) {
  const inv = useInv(); const { toast } = useToast();
  const create = useAdminCreateShippingRate(); const update = useAdminUpdateShippingRate();
  const [f, setF] = useState({ countryCode: r?.countryCode ?? "", countryName: r?.countryName ?? "", currencyDefault: (r?.currencyDefault ?? "EUR") as Currency, eur: fromCents(r?.flatRateEurCents ?? 0), chf: fromCents(r?.flatRateChfCents ?? 0), freeEur: fromCents(r?.freeShippingThresholdEurCents), freeChf: fromCents(r?.freeShippingThresholdChfCents), vat: String(r?.vatRatePercent ?? ""), days: r?.estimatedDays ?? "", active: r?.active ?? true });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const common = { countryName: f.countryName, currencyDefault: f.currencyDefault, flatRateEurCents: toCents(f.eur || "0"), flatRateChfCents: toCents(f.chf || "0"), freeShippingThresholdEurCents: f.freeEur ? toCents(f.freeEur) : null, freeShippingThresholdChfCents: f.freeChf ? toCents(f.freeChf) : null, vatRatePercent: Number(f.vat), estimatedDays: f.days, active: f.active };
    const o = { onSuccess: () => { inv(getAdminListShippingRatesQueryKey(), ["/api/shipping-rates"]); onDone(); }, onError: (er: unknown) => toast({ title: "Rate not saved", description: errMsg(er), variant: "destructive" }) };
    if (r) update.mutate({ id: r.id, data: common }, o); else create.mutate({ data: { ...common, countryCode: f.countryCode.toUpperCase() } }, o);
  };
  const i = (k: Exclude<keyof typeof f, "active" | "currencyDefault">, l: string, dis = false) => <F label={l}><input disabled={dis} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inputCls} data-testid={`input-rate-${k}`} /></F>;
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-4">
      {i("countryCode", "Country code (ISO-2)", !!r)}{i("countryName", "Country name")}
      <F label="Default currency"><select value={f.currencyDefault} onChange={(e) => setF({ ...f, currencyDefault: e.target.value as Currency })} className={inputCls}><option>EUR</option><option>CHF</option></select></F>
      {i("vat", "VAT rate %")}{i("eur", "Flat rate EUR")}{i("chf", "Flat rate CHF")}{i("freeEur", "Free over EUR (optional)")}{i("freeChf", "Free over CHF (optional)")}{i("days", "Estimated days (e.g. 2–4)")}
      <label className="flex items-center gap-2 text-sm self-end pb-3"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} />Active</label>
      <button disabled={create.isPending || update.isPending} className={`${btnPrimary} col-span-2`} data-testid="button-save-rate">Save rate</button>
    </form>
  );
}

function Shipping() {
  const inv = useInv(); const { toast } = useToast();
  const { data, isLoading, isError, refetch } = useAdminListShippingRates({ query: { queryKey: getAdminListShippingRatesQueryKey() } });
  const del = useAdminDeleteShippingRate();
  const [edit, setEdit] = useState<ShippingRate | null | "new">(null);
  return (
    <div>
      <div className="flex justify-end mb-4"><button onClick={() => setEdit("new")} className={btnGhost} data-testid="button-new-rate"><Plus className="h-4 w-4" />New country</button></div>
      {isLoading ? <div className="h-40 bg-muted animate-pulse" /> : isError ? <ErrorState message="Rates didn't load." onRetry={() => refetch()} /> : !data?.length ? <Empty title="No shipping countries" body="Add a country to start selling there." /> : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.map((r) => (
            <div key={r.id} className={`border hairline bg-card p-4 ${!r.active ? "opacity-60" : ""}`} data-testid={`card-rate-${r.id}`}>
              <div className="flex justify-between items-start"><div><p className="font-mono text-xs text-muted-foreground">{r.countryCode} · {r.currencyDefault}</p><p className="font-display text-xl">{r.countryName}</p></div>
                <div className="flex"><button onClick={() => setEdit(r)} className="p-1.5 hover:bg-muted" data-testid={`button-edit-rate-${r.id}`}><Pencil className="h-3.5 w-3.5" /></button><button onClick={() => confirm(`Remove ${r.countryName}?`) && del.mutate({ id: r.id }, { onSuccess: () => inv(getAdminListShippingRatesQueryKey(), ["/api/shipping-rates"]), onError: (e) => toast({ title: "Failed", description: errMsg(e), variant: "destructive" }) })} className="p-1.5 hover:bg-muted text-destructive" data-testid={`button-delete-rate-${r.id}`}><Trash2 className="h-3.5 w-3.5" /></button></div></div>
              <p className="text-xs mt-3 text-muted-foreground">{formatMoney(r.flatRateEurCents, "EUR")} / {formatMoney(r.flatRateChfCents, "CHF")} · VAT {r.vatRatePercent}% · {r.estimatedDays} days</p>
            </div>
          ))}
        </div>
      )}
      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "New shipping country" : "Edit shipping rate"}>{edit !== null && <RateForm r={edit === "new" ? null : edit} onDone={() => setEdit(null)} />}</Sheet>
    </div>
  );
}

/* ---------------- Orders ---------------- */
function OrderManage({ o, onDone }: { o: Order; onDone: () => void }) {
  const inv = useInv(); const { toast } = useToast();
  const upd = useAdminUpdateOrder(); const refund = useAdminRefundOrder();
  const [status, setStatus] = useState<OrderStatus>(o.status);
  const [tn, setTn] = useState(o.trackingNumber ?? ""); const [tc, setTc] = useState(o.trackingCarrier ?? "");
  const [amt, setAmt] = useState(""); const [reason, setReason] = useState("");
  const refresh = () => inv(getAdminListOrdersQueryKey(), getGetAdminDashboardQueryKey());
  const onErr = (e: unknown) => toast({ title: "Failed", description: errMsg(e), variant: "destructive" });
  const refundable = o.totalCents - o.refundedCents;
  return (
    <div className="space-y-6">
      <OrderDetail order={o} />
      <form className="grid grid-cols-3 gap-3 items-end" onSubmit={(e) => { e.preventDefault(); upd.mutate({ id: o.id, data: { status, trackingNumber: nn(tn), trackingCarrier: nn(tc) } }, { onSuccess: () => { refresh(); toast({ title: "Order updated" }); onDone(); }, onError: onErr }); }}>
        <F label="Status"><select value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)} className={inputCls} data-testid="select-order-status">{["pending", "paid", "shipped", "delivered", "cancelled", "refunded"].map((s) => <option key={s}>{s}</option>)}</select></F>
        <F label="Carrier"><input value={tc} onChange={(e) => setTc(e.target.value)} placeholder="PostNord" className={inputCls} data-testid="input-tracking-carrier" /></F>
        <F label="Tracking no."><input value={tn} onChange={(e) => setTn(e.target.value)} className={inputCls} data-testid="input-tracking-number" /></F>
        <button disabled={upd.isPending} className={`${btnPrimary} col-span-3 h-11`} data-testid="button-update-order">Update order</button>
      </form>
      <form className="border-t hairline pt-5 grid grid-cols-3 gap-3 items-end" onSubmit={(e) => { e.preventDefault(); if (!confirm(`Refund ${amt ? `${o.currency} ${amt}` : "in full"}?`)) return; refund.mutate({ id: o.id, data: { amountCents: amt ? toCents(amt) : null, reason } }, { onSuccess: () => { refresh(); toast({ title: "Refund issued" }); onDone(); }, onError: onErr }); }}>
        <p className="col-span-3 eyebrow">Refund · up to {formatMoney(refundable, o.currency)}</p>
        <F label={`Amount ${o.currency} (blank = full)`}><input type="number" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} className={inputCls} data-testid="input-refund-amount" /></F>
        <F label="Reason" cls="col-span-2"><input required value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} data-testid="input-refund-reason" /></F>
        <button disabled={refund.isPending || refundable <= 0} className="col-span-3 h-11 border border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors text-sm disabled:opacity-40" data-testid="button-refund">{amt ? "Issue partial refund" : "Issue full refund"}</button>
      </form>
    </div>
  );
}

function Orders() {
  const [search, setSearch] = useState(""); const [status, setStatus] = useState(""); const [currency, setCurrency] = useState("");
  const params = { ...(search ? { search } : {}), ...(status ? { status: status as OrderStatus } : {}), ...(currency ? { currency: currency as Currency } : {}) };
  const { data, isLoading, isError, refetch } = useAdminListOrders(params, { query: { queryKey: getAdminListOrdersQueryKey(params) } });
  const [sel, setSel] = useState<Order | null>(null);
  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-5">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order no. or email" className={`${inputCls} max-w-xs`} data-testid="input-order-search" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} w-40`} data-testid="select-order-filter-status"><option value="">All statuses</option>{["pending", "paid", "shipped", "delivered", "cancelled", "refunded"].map((s) => <option key={s}>{s}</option>)}</select>
        <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={`${inputCls} w-32`} data-testid="select-order-filter-currency"><option value="">EUR + CHF</option><option>EUR</option><option>CHF</option></select>
      </div>
      {isLoading ? <div className="h-48 bg-muted animate-pulse" /> : isError ? <ErrorState message="Orders didn't load." onRetry={() => refetch()} /> : !data?.length ? <Empty title="No matching orders" body="Adjust the filters." /> : (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="text-left eyebrow border-b hairline"><th className="py-2 font-normal">Order</th><th className="font-normal">Date</th><th className="font-normal">Customer</th><th className="font-normal">Ship to</th><th className="font-normal">Status</th><th className="font-normal text-right">Total</th></tr></thead>
          <tbody>{data.map((o) => (
            <tr key={o.id} onClick={() => setSel(o)} className="border-b hairline cursor-pointer hover:bg-muted/50" data-testid={`row-admin-order-${o.id}`}>
              <td className="py-3 font-mono">{o.orderNumber}</td><td className="text-xs">{format(new Date(o.createdAt), "d MMM HH:mm")}</td><td className="text-xs">{o.email}</td><td className="font-mono text-xs">{o.shippingCountryCode}</td><td><StatusPill status={o.status} /></td><td className="text-right tabular-nums">{formatMoney(o.totalCents, o.currency)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? `Order ${sel.orderNumber}` : ""}>{sel && <OrderManage key={sel.id} o={sel} onDone={() => setSel(null)} />}</Sheet>
    </div>
  );
}

/* ---------------- Audit ---------------- */
function AuditList({ entries }: { entries: { id: number; action: string; entityType: string; entityId?: string | null; summary?: string | null; adminUserId: string; createdAt: string }[] }) {
  if (!entries.length) return <p className="text-sm text-muted-foreground">No activity recorded.</p>;
  return (
    <ol className="border-l hairline ml-1">
      {entries.map((e) => (
        <li key={e.id} className="pl-5 pb-4 relative" data-testid={`row-audit-${e.id}`}>
          <span className="absolute -left-[4px] top-1.5 h-2 w-2 rounded-full bg-primary" />
          <p className="text-sm"><span className="font-mono text-xs bg-muted px-1.5 py-0.5 mr-2">{e.action}</span>{e.summary ?? `${e.entityType} ${e.entityId ?? ""}`}</p>
          <p className="text-[11px] text-muted-foreground font-mono mt-1">{format(new Date(e.createdAt), "d MMM yyyy HH:mm:ss")} · {e.entityType}{e.entityId ? `#${e.entityId}` : ""} · {e.adminUserId.slice(0, 12)}</p>
        </li>
      ))}
    </ol>
  );
}

function Audit() {
  const { data, isLoading, isError, refetch } = useAdminListAuditLogs({ query: { queryKey: getAdminListAuditLogsQueryKey() } });
  if (isLoading) return <div className="h-64 bg-muted animate-pulse" />;
  if (isError || !data) return <ErrorState message="Audit log unavailable." onRetry={() => refetch()} />;
  return <AuditList entries={data} />;
}

/* ---------------- Shell ---------------- */
const tabs = [["dashboard", "Overview"], ["products", "Products"], ["promos", "Promo codes"], ["shipping", "Shipping"], ["orders", "Orders"], ["audit", "Audit log"]] as const;

export default function Admin() {
  const { data: s, isLoading, isError, refetch } = useGetAdmin2faStatus({ query: { queryKey: getGetAdmin2faStatusQueryKey(), retry: false } });
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("dashboard");
  if (isLoading) return <div className="min-h-[60dvh] grid place-items-center"><div className="h-40 w-80 bg-muted animate-pulse" /></div>;
  if (isError && !s) return <ErrorState message="We couldn't verify your admin status." onRetry={() => refetch()} />;
  if (!s?.isAdmin) return (
    <div className="min-h-[70dvh] grid place-items-center px-5">
      <div className="max-w-md text-center rise">
        <Lock className="h-8 w-8 mx-auto text-primary" strokeWidth={1.25} />
        <p className="eyebrow mt-6">Staff only</p>
        <h1 className="font-display text-5xl font-light mt-2">This door is <span className="italic">for the studio.</span></h1>
        <p className="text-muted-foreground mt-4 text-sm" data-testid="text-access-denied">Your account doesn't have admin access. If you work with us, ask Ida to grant the admin role.</p>
        <Link href="/" className={`${btnGhost} mt-8`}>Back to the shop</Link>
      </div>
    </div>
  );
  if (!s.twoFactorConfigured || !s.twoFactorVerified) return <TwoFactor configured={s.twoFactorConfigured} />;
  return (
    <div className="mx-auto max-w-[1400px] px-5 md:px-10 pt-10">
      <div className="flex items-end justify-between border-b hairline pb-6">
        <div><p className="eyebrow">Studio admin · 2FA verified</p><h1 className="font-display text-5xl font-light mt-2">Back room</h1></div>
        <Logo className="hidden md:flex opacity-60" />
      </div>
      <div className="flex gap-1 overflow-x-auto mt-6 mb-8 border-b hairline">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-4 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${tab === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`} data-testid={`tab-admin-${k}`}>{l}</button>)}
      </div>
      <div key={tab} className="rise">
        {tab === "dashboard" && <Dashboard />}{tab === "products" && <Products />}{tab === "promos" && <Promos />}{tab === "shipping" && <Shipping />}{tab === "orders" && <Orders />}{tab === "audit" && <Audit />}
      </div>
    </div>
  );
}
