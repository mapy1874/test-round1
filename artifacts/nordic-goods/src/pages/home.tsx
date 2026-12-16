import { Link } from "wouter";
import { ArrowUpRight } from "lucide-react";
import { useListProducts, getListProductsQueryKey, useListCategories } from "@workspace/api-client-react";
import { ProductCard, ProductCardSkeleton } from "@/components/product-card";
import { btnPrimary, ErrorState } from "@/components/layout";
import { useShop } from "@/lib/store";

const B = import.meta.env.BASE_URL.replace(/\/$/, "");
const catImg = [`${B}/images/product-vase.jpg`, `${B}/images/product-chair.jpg`, `${B}/images/product-throw.jpg`, `${B}/images/product-lamp.jpg`, `${B}/images/product-tray.jpg`];

export default function Home() {
  const { currency } = useShop();
  const params = { featured: true, currency };
  const featured = useListProducts(params, { query: { queryKey: getListProductsQueryKey(params) } });
  const cats = useListCategories();

  return (
    <div>
      {/* Hero */}
      <section className="mx-auto max-w-[1400px] px-5 md:px-10 pt-6 md:pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
          <div className="lg:col-span-5 pb-4 lg:pb-16 order-2 lg:order-1">
            <p className="eyebrow rise">Room 01 — Autumn edit, Copenhagen</p>
            <h1 className="font-display font-light text-[3.4rem] leading-[0.95] md:text-[5.5rem] mt-5 rise" style={{ animationDelay: "90ms" }}>
              Objects<br />for slow<br /><span className="italic text-primary">rooms.</span>
            </h1>
            <p className="mt-8 max-w-md text-[15px] leading-relaxed text-foreground/75 rise" style={{ animationDelay: "180ms" }}>
              Stoneware thrown in Bornholm, oak joined in Jutland, linen woven in Kaunas. Each piece is made in small runs and priced with VAT and duties already settled — in euros or francs.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-6 rise" style={{ animationDelay: "260ms" }}>
              <Link href="/shop" className={btnPrimary} data-testid="link-hero-shop">Walk the catalogue <ArrowUpRight className="h-4 w-4" /></Link>
              <a href="#story" className="text-sm link-u">Our studio</a>
            </div>
          </div>
          <div className="lg:col-span-7 order-1 lg:order-2 relative">
            <div className="relative aspect-[4/5] md:aspect-[5/4] overflow-hidden bg-muted">
              <img src={`${B}/images/hero.jpg`} alt="Oak bench with stoneware vase in a limewashed room" className="h-full w-full object-cover animate-[rise_1.6s_cubic-bezier(.2,.7,.1,1)_both] scale-[1.02]" />
            </div>
            <div className="absolute -bottom-5 left-5 md:-left-8 bg-background px-5 py-4 border hairline max-w-[230px]">
              <p className="eyebrow">Shipping to</p>
              <p className="font-display text-lg leading-tight mt-1">27 EU states + Switzerland. Prices shown in {currency}.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Marquee of materials */}
      <section className="mt-24 border-y hairline overflow-hidden">
        <div className="flex whitespace-nowrap py-5 animate-[marq_40s_linear_infinite]" style={{ width: "max-content" }}>
          {Array.from({ length: 2 }).map((_, k) => (
            <div key={k} className="flex">
              {["Stoneware", "Solid oak", "Washed linen", "Mouth-blown glass", "Paper cord", "Brass", "Wool bouclé", "Ash"].map((m) => (
                <span key={m} className="font-display text-3xl md:text-4xl font-light px-8 flex items-center gap-8">{m}<span className="h-1.5 w-1.5 rounded-full bg-primary" /></span>
              ))}
            </div>
          ))}
        </div>
        <style>{`@keyframes marq{to{transform:translateX(-50%)}}`}</style>
      </section>

      {/* Featured */}
      <section className="mx-auto max-w-[1400px] px-5 md:px-10 mt-28">
        <div className="flex items-end justify-between mb-12 gap-6">
          <div>
            <p className="eyebrow">Featured pieces</p>
            <h2 className="font-display text-4xl md:text-6xl font-light mt-2">On the plinth <span className="italic">this month</span></h2>
          </div>
          <Link href="/shop" className="hidden md:inline text-sm link-u">See everything</Link>
        </div>
        {featured.isError ? <ErrorState message="The featured room is closed for a moment." onRetry={() => featured.refetch()} /> : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-x-6 gap-y-14">
            {featured.isLoading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="lg:col-span-3"><ProductCardSkeleton /></div>)}
            {featured.data?.slice(0, 5).map((p, i) => (
              <div key={p.id} className={i === 0 ? "lg:col-span-6 lg:row-span-2" : i === 1 ? "lg:col-span-3 lg:mt-24" : "lg:col-span-3"}>
                <ProductCard p={p} index={i} tall={i === 0} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Categories index */}
      <section className="mx-auto max-w-[1400px] px-5 md:px-10 mt-36">
        <p className="eyebrow mb-6">The index</p>
        <div className="border-t hairline">
          {cats.isLoading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 border-b hairline animate-pulse bg-muted/40" />)}
          {cats.data?.map((c, i) => (
            <Link key={c.id} href={`/shop?category=${c.slug}`} className="group grid grid-cols-12 items-center py-6 md:py-8 border-b hairline relative" data-testid={`link-category-${c.slug}`}>
              <span className="col-span-2 md:col-span-1 font-mono text-xs text-muted-foreground">0{i + 1}</span>
              <span className="col-span-7 md:col-span-6 font-display text-3xl md:text-6xl font-light group-hover:italic group-hover:text-primary transition-all duration-500 group-hover:translate-x-3">{c.name}</span>
              <span className="hidden md:block col-span-3 text-sm text-muted-foreground">{c.description}</span>
              <span className="col-span-3 md:col-span-2 text-right font-mono text-xs">{c.productCount} pieces</span>
              <img src={catImg[i % catImg.length]} alt="" className="pointer-events-none hidden lg:block absolute right-[22%] top-1/2 -translate-y-1/2 w-44 aspect-[4/5] object-cover opacity-0 scale-90 rotate-[-3deg] group-hover:opacity-100 group-hover:scale-100 group-hover:rotate-0 transition-all duration-500 z-10" />
            </Link>
          ))}
        </div>
      </section>

      {/* Story */}
      <section id="story" className="mt-36 bg-primary text-primary-foreground">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10 py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <img src={`${B}/images/studio.jpg`} alt="Ceramicist shaping clay" className="w-full aspect-[4/3] object-cover" />
          </div>
          <div className="lg:col-span-5 lg:col-start-8">
            <p className="eyebrow !text-primary-foreground/60">Since 2014 — Bredgade 34</p>
            <h2 className="font-display text-4xl md:text-5xl font-light mt-4 leading-[1.05]">We started as a gallery that refused to sell anything we wouldn't live with.</h2>
            <p className="mt-6 text-primary-foreground/80 leading-relaxed">Eleven makers, four countries, no warehouses full of maybe. We commission in runs of 40 to 120, photograph each piece in the same north-facing room, and ship it in recycled pulp from Copenhagen.</p>
            <div className="mt-10 grid grid-cols-3 gap-6 border-t border-primary-foreground/20 pt-6">
              {[["11", "makers"], ["63", "pieces in rotation"], ["4.2 yrs", "avg. first repair"]].map(([n, l]) => (
                <div key={l}><p className="font-display text-3xl">{n}</p><p className="text-xs text-primary-foreground/60 mt-1">{l}</p></div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Promises */}
      <section className="mx-auto max-w-[1400px] px-5 md:px-10 mt-28 grid grid-cols-1 md:grid-cols-12 gap-10">
        <h3 className="md:col-span-4 font-display text-3xl font-light">Quiet promises,<br /><span className="italic">kept in writing.</span></h3>
        <div className="md:col-span-8 grid sm:grid-cols-2 gap-x-10 gap-y-8">
          {[
            ["14-day withdrawal", "EU and Swiss customers can change their mind within 14 days of delivery — no reason needed.", "/legal/returns"],
            ["VAT always included", "The price you see is the price you pay. Swiss orders ship DDP; no surprise customs bill.", "/legal/terms"],
            ["Data stays in the EU", "Hosted in Frankfurt. Export or erase your account at any time from your profile.", "/legal/privacy"],
            ["Repairs for life", "Oak refinished, linen re-hemmed, lamps rewired. Write to the studio and we'll arrange it.", "/legal/imprint"],
          ].map(([t, b, h]) => (
            <Link key={t} href={h} className="group border-t hairline pt-5 block">
              <p className="font-medium flex items-center justify-between">{t}<ArrowUpRight className="h-4 w-4 opacity-40 group-hover:opacity-100 group-hover:rotate-45 transition-all" /></p>
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{b}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
