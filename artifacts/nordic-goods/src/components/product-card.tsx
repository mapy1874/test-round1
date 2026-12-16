import { Link } from "wouter";
import type { Product } from "@workspace/api-client-react";
import { formatMoney, img, useShop, variantPrice } from "@/lib/store";

export function ProductCard({ p, index = 0, tall = false }: { p: Product; index?: number; tall?: boolean }) {
  const { currency } = useShop();
  const prices = p.variants.map((v) => variantPrice(v, currency));
  const min = prices.length ? Math.min(...prices) : 0;
  const many = new Set(prices).size > 1;
  const stock = p.variants.reduce((a, v) => a + v.availableStock, 0);
  return (
    <Link href={`/product/${p.slug}`} className="group block rise" style={{ animationDelay: `${index * 70}ms` }} data-testid={`card-product-${p.id}`}>
      <div className={`relative overflow-hidden bg-muted ${tall ? "aspect-[3/4]" : "aspect-[4/5]"}`}>
        <img src={img(p.images[0])} alt={p.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.4s] ease-[cubic-bezier(.2,.7,.1,1)] group-hover:scale-[1.045]" />
        {p.images[1] && <img src={img(p.images[1])} alt="" className="absolute inset-0 h-full w-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-700" />}
        <div className="absolute left-3 top-3 flex gap-1.5">
          {stock === 0 && <span className="bg-background/90 px-2 py-1 text-[10px] font-mono uppercase tracking-widest">Sold out</span>}
          {stock > 0 && stock <= 3 && <span className="bg-primary text-primary-foreground px-2 py-1 text-[10px] font-mono uppercase tracking-widest">{stock} left</span>}
        </div>
        <span className="absolute bottom-3 right-3 bg-background px-3 py-1.5 text-xs translate-y-3 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-500">View piece</span>
      </div>
      <div className="mt-4 flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">{p.categoryName}</p>
          <p className="font-display text-xl mt-1 leading-tight">{p.name}</p>
        </div>
        <p className="text-sm tabular-nums whitespace-nowrap pt-4" data-testid={`text-price-${p.id}`}>{many && <span className="text-muted-foreground text-xs">from </span>}{formatMoney(min, currency)}</p>
      </div>
      {p.variants.some((v) => v.colorHex) && (
        <div className="mt-2 flex gap-1">
          {p.variants.filter((v) => v.colorHex).slice(0, 5).map((v) => <span key={v.id} className="h-2.5 w-2.5 rounded-full border hairline" style={{ background: v.colorHex! }} />)}
        </div>
      )}
    </Link>
  );
}

export function ProductCardSkeleton() {
  return (
    <div>
      <div className="aspect-[4/5] bg-muted animate-pulse" />
      <div className="mt-4 h-3 w-16 bg-muted animate-pulse" />
      <div className="mt-2 h-5 w-40 bg-muted animate-pulse" />
    </div>
  );
}
