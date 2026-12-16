import { useEffect, useState } from "react";
import { Search, Gavel } from "lucide-react";
import {
  useListAuctions,
  getListAuctionsQueryKey,
  useGetMarketplaceSummary,
  getGetMarketplaceSummaryQueryKey,
} from "@workspace/api-client-react";
import { AuctionCard, Empty, ErrorBox } from "@/components/bits";
import { money, errMsg, useRealtime, CATEGORIES } from "@/lib/bp";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const SORTS = [
  { v: "ending_soon", l: "Ending soonest" },
  { v: "newest", l: "Newly listed" },
  { v: "price_high", l: "Highest price" },
  { v: "price_low", l: "Lowest price" },
  { v: "most_bids", l: "Most bids" },
];

export default function Marketplace() {
  const [category, setCategory] = useState<string>("");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sort, setSort] = useState("ending_soon");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const params = { status: "live", sort, ...(category ? { category } : {}), ...(debounced ? { search: debounced } : {}) };
  const list = useListAuctions(params, { query: { queryKey: getListAuctionsQueryKey(params) } });
  const summary = useGetMarketplaceSummary({ query: { queryKey: getGetMarketplaceSummaryQueryKey(), refetchInterval: 20_000 } });
  const live = useRealtime({ marketplace: true });
  const s = summary.data;
  const counts = new Map((s?.categoryCounts ?? []).map((c) => [c.category, c.count]));
  const cats = Array.from(new Set([...CATEGORIES, ...(s?.categoryCounts ?? []).map((c) => c.category)]));

  return (
    <div>
      <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end border-b border-border pb-10">
        <div className="rise">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.3em] text-primary">
            <span className="live-dot" /> {live ? "Floor is live" : "Reconnecting to floor"}
          </div>
          <h1 className="font-display mt-4 text-5xl md:text-7xl font-semibold leading-[0.95] tracking-tight">
            Every second<br />is a <em className="text-primary">bid</em>.
          </h1>
          <p className="mt-5 max-w-md text-muted-foreground">Graded cards, steel chronographs, first-pressings. Lots close on the server clock, and any bid inside the final two minutes buys everyone two more.</p>
        </div>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border rise" style={{ animationDelay: "120ms" }}>
          {[
            ["Live lots", s?.activeAuctionsCount],
            ["Closing < 1h", s?.endingSoonCount],
            ["Bids on floor", s?.totalBidsCount],
            ["Verified sellers", s?.verifiedSellersCount],
          ].map(([l, v]) => (
            <div key={l as string} className="bg-card p-4">
              <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">{l}</div>
              <div className="tabular mt-1 text-3xl font-bold" data-testid={`stat-${String(l).replace(/\W+/g, "-").toLowerCase()}`}>{summary.isLoading ? "--" : (v ?? 0).toLocaleString()}</div>
            </div>
          ))}
          <div className="col-span-2 bg-primary p-4 text-primary-foreground">
            <div className="text-[10px] uppercase tracking-[0.22em] text-primary-foreground/70">Live volume on the floor</div>
            <div className="tabular mt-1 text-3xl font-bold" data-testid="stat-volume">{money(s?.activeVolumeCents)}</div>
          </div>
        </div>
      </section>

      <section className="sticky top-16 z-30 -mx-4 md:-mx-8 bg-background/92 backdrop-blur px-4 md:px-8 py-4 border-b border-border">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            <button onClick={() => setCategory("")} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors", !category ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/40")} data-testid="button-category-all">All lots</button>
            {cats.map((c) => (
              <button key={c} onClick={() => setCategory(c)} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors", category === c ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/40")} data-testid={`button-category-${c}`}>
                {c} <span className="tabular opacity-60">{counts.get(c) ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-2 lg:ml-auto">
            <label className="relative flex-1 lg:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search lots, makers, years" className="w-full rounded-md border border-input bg-card py-2 pl-9 pr-3 text-sm outline-none focus:border-primary" data-testid="input-search" />
            </label>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-md border border-input bg-card px-3 text-sm outline-none" data-testid="select-sort">
              {SORTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          </div>
        </div>
      </section>

      <section className="pt-8">
        {list.isLoading ? (
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i}><Skeleton className="aspect-[4/5] w-full" /><Skeleton className="mt-3 h-4 w-2/3" /><Skeleton className="mt-2 h-6 w-1/3" /></div>
            ))}
          </div>
        ) : list.isError ? (
          <ErrorBox msg={errMsg(list.error)} retry={() => list.refetch()} />
        ) : !list.data?.length ? (
          <Empty icon={<Gavel className="h-6 w-6" />} title="The gavel is resting" body={debounced || category ? "No live lots match that. Loosen the filters or check back when the next drop opens." : "No lots are live right now. Consign something worth fighting over."} />
        ) : (
          <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {list.data.map((a, i) => <AuctionCard key={a.id} a={a} idx={i} />)}
          </div>
        )}
      </section>
    </div>
  );
}
