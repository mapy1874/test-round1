import { useEffect, useState } from "react";
import { useSearch, useLocation, Link } from "wouter";
import { Search } from "lucide-react";
import { useListProducts, getListProductsQueryKey, useListCategories, type ListProductsSort } from "@workspace/api-client-react";
import { ProductCard, ProductCardSkeleton } from "@/components/product-card";
import { PageHead, Empty, ErrorState, btnGhost } from "@/components/layout";
import { useShop } from "@/lib/store";

export default function Shop() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const qs = new URLSearchParams(search);
  const category = qs.get("category") || "";
  const sort = (qs.get("sort") as ListProductsSort) || "newest";
  const [q, setQ] = useState(qs.get("q") || "");
  const [debounced, setDebounced] = useState(q);
  const { currency } = useShop();

  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);

  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(search);
    if (v) n.set(k, v); else n.delete(k);
    setLocation(`/shop${n.toString() ? `?${n}` : ""}`);
  };

  const params = { currency, sort, ...(category ? { category } : {}), ...(debounced ? { search: debounced } : {}) };
  const products = useListProducts(params, { query: { queryKey: getListProductsQueryKey(params) } });
  const cats = useListCategories();
  const activeCat = cats.data?.find((c) => c.slug === category);

  return (
    <div>
      <PageHead eyebrow={`Catalogue · ${products.data?.length ?? "–"} pieces · prices incl. VAT in ${currency}`} title={activeCat ? <>{activeCat.name}</> : <>Everything, <span className="italic">considered.</span></>}>
        {activeCat?.description && <p className="max-w-xl text-muted-foreground">{activeCat.description}</p>}
      </PageHead>
      <div className="sticky top-16 z-30 bg-background/90 backdrop-blur border-b hairline">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10 py-3 flex flex-col md:flex-row md:items-center gap-3 justify-between">
          <div className="flex gap-1 overflow-x-auto -mx-1 px-1">
            <button onClick={() => setParam("category", "")} className={`px-3 py-1.5 text-sm whitespace-nowrap rounded-full transition-colors ${!category ? "bg-secondary text-secondary-foreground" : "hover:bg-muted"}`} data-testid="button-category-all">All</button>
            {cats.data?.map((c) => (
              <button key={c.id} onClick={() => setParam("category", c.slug)} className={`px-3 py-1.5 text-sm whitespace-nowrap rounded-full transition-colors ${category === c.slug ? "bg-secondary text-secondary-foreground" : "hover:bg-muted"}`} data-testid={`button-category-${c.slug}`}>
                {c.name} <span className="font-mono text-[10px] opacity-60">{c.productCount}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <label className="relative flex-1 md:w-64">
              <Search className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search oak, linen, vase…" className="w-full bg-transparent border-b border-input focus:border-foreground outline-none pl-6 py-1.5 text-sm" data-testid="input-search" />
            </label>
            <select value={sort} onChange={(e) => setParam("sort", e.target.value)} className="bg-transparent text-sm border-b border-input py-1.5 outline-none" data-testid="select-sort">
              <option value="newest">Newest</option>
              <option value="price_asc">Price, low to high</option>
              <option value="price_desc">Price, high to low</option>
            </select>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 mt-12">
        {products.isError ? <ErrorState message="We couldn't open the catalogue." onRetry={() => products.refetch()} /> :
          products.isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-14">{Array.from({ length: 6 }).map((_, i) => <ProductCardSkeleton key={i} />)}</div>
          ) : products.data && products.data.length === 0 ? (
            <Empty title="An empty plinth" body={debounced ? `Nothing in the studio matches "${debounced}". Try a material — oak, linen, stoneware.` : "This room is being rehung. New pieces arrive soon."}
              action={<Link href="/shop" className={btnGhost} onClick={() => setQ("")}>Clear filters</Link>} />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-16">
              {products.data?.map((p, i) => <div key={p.id} className={i % 3 === 1 ? "lg:translate-y-12" : ""}><ProductCard p={p} index={i} /></div>)}
            </div>
          )}
      </div>
    </div>
  );
}
