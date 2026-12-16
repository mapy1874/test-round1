import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Minus, Plus } from "lucide-react";
import { useGetProduct, getGetProductQueryKey, useAddCartItem, type ProductVariant } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { btnPrimary, ErrorState, Empty, btnGhost } from "@/components/layout";
import { errMsg, formatMoney, img, useShop, variantPrice } from "@/lib/store";

export default function ProductPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { currency, pulseCart, invalidateCart } = useShop();
  const { toast } = useToast();
  const { data: p, isLoading, isError, error, refetch } = useGetProduct(slug, { query: { enabled: !!slug, queryKey: getGetProductQueryKey(slug) } });
  const [variantId, setVariantId] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [imgIdx, setImgIdx] = useState(0);
  const [added, setAdded] = useState(false);
  const add = useAddCartItem();

  useEffect(() => {
    if (p && (variantId === null || !p.variants.some((v) => v.id === variantId))) {
      setVariantId((p.variants.find((v) => v.availableStock > 0) ?? p.variants[0])?.id ?? null);
      setImgIdx(0);
    }
  }, [p, variantId]);

  const v: ProductVariant | undefined = p?.variants.find((x) => x.id === variantId);
  const sizes = useMemo(() => Array.from(new Set(p?.variants.map((x) => x.size).filter(Boolean) as string[])), [p]);
  const colors = useMemo(() => {
    const m = new Map<string, string | null>();
    p?.variants.forEach((x) => x.color && m.set(x.color, x.colorHex ?? null));
    return Array.from(m.entries());
  }, [p]);

  const pick = (size?: string | null, color?: string | null) => {
    if (!p) return;
    const s = size !== undefined ? size : v?.size;
    const c = color !== undefined ? color : v?.color;
    const match = p.variants.find((x) => x.size === s && x.color === c) ?? p.variants.find((x) => (size !== undefined ? x.size === s : x.color === c));
    if (match) { setVariantId(match.id); setQty(1); }
  };

  const onAdd = () => {
    if (!v) return;
    add.mutate({ data: { variantId: v.id, quantity: qty } }, {
      onSuccess: () => {
        invalidateCart(); pulseCart(); setAdded(true);
        setTimeout(() => setAdded(false), 2200);
      },
      onError: (e) => toast({ title: "Could not add to cart", description: errMsg(e), variant: "destructive" }),
    });
  };

  if (isLoading) return (
    <div className="mx-auto max-w-[1400px] px-5 md:px-10 pt-10 grid lg:grid-cols-12 gap-10">
      <div className="lg:col-span-7 aspect-[4/5] bg-muted animate-pulse" />
      <div className="lg:col-span-5 space-y-4 pt-10"><div className="h-3 w-24 bg-muted animate-pulse" /><div className="h-14 w-3/4 bg-muted animate-pulse" /><div className="h-24 bg-muted animate-pulse" /></div>
    </div>
  );
  if (isError) {
    const notFound = (error as { status?: number } | null)?.status === 404;
    return notFound
      ? <Empty title="This piece has left the room" body="It may have sold through or been retired from the collection." action={<Link href="/shop" className={btnGhost}>Back to catalogue</Link>} />
      : <ErrorState message="We couldn't load this piece." onRetry={() => refetch()} />;
  }
  if (!p) return null;

  const images = p.images.length ? p.images : [""];
  const avail = v?.availableStock ?? 0;
  const stockLabel = !v ? "" : avail === 0 ? "Sold out" : avail <= 3 ? `Only ${avail} left in the studio` : "In stock — ships in 2–4 days";

  return (
    <div className="mx-auto max-w-[1400px] px-5 md:px-10 pt-8">
      <nav className="text-xs text-muted-foreground font-mono mb-6 flex gap-2">
        <Link href="/shop" className="link-u">Catalogue</Link>/<Link href={`/shop?category=${p.categorySlug}`} className="link-u">{p.categoryName}</Link>/<span className="text-foreground">{p.name}</span>
      </nav>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
        <div className="lg:col-span-7">
          <div className="relative aspect-[4/5] overflow-hidden bg-muted">
            <AnimatePresence mode="wait">
              <motion.img key={imgIdx} src={img(images[imgIdx])} alt={p.name} initial={{ opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} className="absolute inset-0 h-full w-full object-cover" data-testid="img-product" />
            </AnimatePresence>
          </div>
          {images.length > 1 && (
            <div className="mt-3 flex gap-3">
              {images.map((s, i) => (
                <button key={i} onClick={() => setImgIdx(i)} className={`w-20 aspect-square overflow-hidden border-2 transition-colors ${i === imgIdx ? "border-foreground" : "border-transparent opacity-60 hover:opacity-100"}`} data-testid={`button-thumb-${i}`}>
                  <img src={img(s)} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="lg:col-span-5 lg:sticky lg:top-24 self-start">
          <p className="eyebrow rise">{p.categoryName}</p>
          <h1 className="font-display text-5xl md:text-6xl font-light mt-3 leading-[1] rise" data-testid="text-product-name">{p.name}</h1>
          <div className="mt-6 flex items-baseline gap-3 rise">
            <motion.span key={`${v?.id}-${currency}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-2xl tabular-nums" data-testid="text-product-price">{v ? formatMoney(variantPrice(v, currency), currency) : "—"}</motion.span>
            <span className="text-xs text-muted-foreground">incl. VAT · shipping calculated in cart</span>
          </div>
          <p className="mt-6 text-foreground/80 leading-relaxed">{p.description}</p>

          {sizes.length > 0 && (
            <div className="mt-8">
              <p className="eyebrow mb-3">Size</p>
              <div className="flex flex-wrap gap-2">
                {sizes.map((s) => (
                  <button key={s} onClick={() => pick(s, undefined)} className={`px-4 h-10 border text-sm transition-colors ${v?.size === s ? "bg-secondary text-secondary-foreground border-secondary" : "hairline hover:border-foreground"}`} data-testid={`button-size-${s}`}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {colors.length > 0 && (
            <div className="mt-6">
              <p className="eyebrow mb-3">Colour — <span className="text-foreground normal-case tracking-normal">{v?.color}</span></p>
              <div className="flex flex-wrap gap-3">
                {colors.map(([c, hex]) => (
                  <button key={c} onClick={() => pick(undefined, c)} title={c} className={`h-9 w-9 rounded-full p-0.5 border-2 transition-all ${v?.color === c ? "border-foreground scale-110" : "border-transparent hover:scale-105"}`} data-testid={`button-color-${c}`}>
                    <span className="block h-full w-full rounded-full border hairline" style={{ background: hex ?? "hsl(var(--muted))" }} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {sizes.length === 0 && colors.length === 0 && p.variants.length > 1 && (
            <div className="mt-8 flex flex-wrap gap-2">
              {p.variants.map((x) => <button key={x.id} onClick={() => setVariantId(x.id)} className={`px-4 h-10 border text-sm ${x.id === variantId ? "bg-secondary text-secondary-foreground" : "hairline"}`} data-testid={`button-variant-${x.id}`}>{x.name}</button>)}
            </div>
          )}

          <div className="mt-8 flex items-center justify-between text-xs">
            <span className={`flex items-center gap-2 ${avail === 0 ? "text-destructive" : avail <= 3 ? "text-primary" : "text-foreground/70"}`} data-testid="status-stock">
              <span className={`h-1.5 w-1.5 rounded-full ${avail === 0 ? "bg-destructive" : avail <= 3 ? "bg-primary animate-pulse" : "bg-[hsl(150_30%_40%)]"}`} />{stockLabel}
            </span>
            <span className="font-mono text-muted-foreground" data-testid="text-sku">SKU {v?.sku}</span>
          </div>

          <div className="mt-4 flex gap-3">
            <div className="flex items-center border hairline h-12">
              <button onClick={() => setQty(Math.max(1, qty - 1))} className="w-10 h-full grid place-items-center hover:bg-muted" data-testid="button-qty-minus"><Minus className="h-3.5 w-3.5" /></button>
              <span className="w-8 text-center tabular-nums text-sm" data-testid="text-qty">{qty}</span>
              <button onClick={() => setQty(Math.min(avail || 1, qty + 1, 50))} className="w-10 h-full grid place-items-center hover:bg-muted" data-testid="button-qty-plus"><Plus className="h-3.5 w-3.5" /></button>
            </div>
            <button onClick={onAdd} disabled={!v || avail === 0 || add.isPending} className={`${btnPrimary} flex-1 relative overflow-hidden`} data-testid="button-add-to-cart">
              <AnimatePresence mode="wait" initial={false}>
                {added ? (
                  <motion.span key="ok" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} className="flex items-center gap-2"><Check className="h-4 w-4" /> Added to your cart</motion.span>
                ) : (
                  <motion.span key="add" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }}>{avail === 0 ? "Sold out" : add.isPending ? "Adding…" : "Add to cart"}</motion.span>
                )}
              </AnimatePresence>
            </button>
          </div>
          <AnimatePresence>{added && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}><Link href="/cart" className="mt-3 inline-block text-sm link-u" data-testid="link-view-cart">View cart and checkout</Link></motion.div>}</AnimatePresence>

          <dl className="mt-10 border-t hairline">
            {[["Materials", p.materials], ["Dimensions", p.dimensions], ["Care", p.careInstructions]].filter(([, x]) => x).map(([k, x]) => (
              <details key={k} className="group border-b hairline py-4" open={k === "Materials"}>
                <summary className="flex justify-between cursor-pointer list-none text-sm font-medium">{k}<Plus className="h-4 w-4 transition-transform group-open:rotate-45" /></summary>
                <p className="mt-3 text-sm text-muted-foreground leading-relaxed whitespace-pre-line">{x}</p>
              </details>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
