import { useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Plus, X, Pencil, Ban, Package } from "lucide-react";
import {
  useVerifySellerIdentity,
  useCreateAuction,
  useUpdateAuction,
  useCancelAuction,
  useListAuctions,
  getListAuctionsQueryKey,
  getGetCurrentUserQueryKey,
  getGetAuctionQueryKey,
  useGetAuction,
  type AuctionSummary,
} from "@workspace/api-client-react";
import { useMe } from "@/components/shell";
import { PageHead, Empty, NeedAuth, Countdown, ReserveBadge } from "@/components/bits";
import { money, errMsg, CATEGORIES } from "@/lib/bp";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

const inp = "w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary";
const lbl = "mb-1.5 block text-[10px] uppercase tracking-[0.22em] text-muted-foreground";

function Verify() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const v = useVerifySellerIdentity();
  const [f, setF] = useState({ legalName: "", businessType: "individual" as "individual" | "business", country: "US", payoutBankLast4: "" });
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
      <div className="rounded-md bg-sidebar p-8 text-sidebar-foreground">
        <ShieldCheck className="h-8 w-8 text-sidebar-primary" />
        <h2 className="font-display mt-4 text-3xl">Become a verified consignor.</h2>
        <p className="mt-3 text-sm text-sidebar-foreground/70">Identity runs through Stripe Connect. Payouts land after the buyer confirms receipt, minus the platform fee. Verified sellers carry the teal seal on every lot.</p>
      </div>
      <form className="space-y-4 rounded-md border border-card-border bg-card p-6" onSubmit={(e) => { e.preventDefault(); v.mutate({ data: f }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); toast({ title: "Identity verified", description: "Your studio is open." }); }, onError: (e) => toast({ title: "Verification failed", description: errMsg(e), variant: "destructive" }) }); }}>
        <div><label className={lbl}>Legal name</label><input className={inp} value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} required minLength={2} data-testid="input-legal-name" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Entity</label><select className={inp} value={f.businessType} onChange={(e) => setF({ ...f, businessType: e.target.value as "individual" | "business" })} data-testid="select-business-type"><option value="individual">Individual</option><option value="business">Business</option></select></div>
          <div><label className={lbl}>Country</label><input className={inp} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value.toUpperCase() })} required data-testid="input-country" /></div>
        </div>
        <div><label className={lbl}>Payout bank, last 4</label><input className={inp + " tabular"} value={f.payoutBankLast4} maxLength={4} onChange={(e) => setF({ ...f, payoutBankLast4: e.target.value.replace(/\D/g, "") })} required minLength={4} data-testid="input-bank-last4" /></div>
        <button disabled={v.isPending} className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-60" data-testid="button-verify-seller">{v.isPending ? "Verifying with Stripe" : "Verify with Stripe Connect"}</button>
      </form>
    </div>
  );
}

type Form = { title: string; description: string; category: string; condition: string; imageUrls: string[]; start: string; reserve: string; endsAt: string };
const blank = (): Form => {
  const d = new Date(Date.now() + 3 * 86400000);
  d.setSeconds(0, 0);
  return { title: "", description: "", category: CATEGORIES[0], condition: "", imageUrls: [""], start: "", reserve: "", endsAt: new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) };
};

function ListingForm({ initial, busy, onSubmit, cta }: { initial: Form; busy: boolean; onSubmit: (f: Form) => void; cta: string }) {
  const [f, setF] = useState<Form>(initial);
  const set = (k: keyof Form, v: string | string[]) => setF({ ...f, [k]: v });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(f); }}>
      <div><label className={lbl}>Title</label><input className={inp} value={f.title} onChange={(e) => set("title", e.target.value)} required minLength={4} maxLength={140} placeholder="1969 Heuer Carrera 2447N, tropical dial" data-testid="input-title" /></div>
      <div><label className={lbl}>Catalogue note</label><textarea className={inp + " min-h-24"} value={f.description} onChange={(e) => set("description", e.target.value)} required minLength={10} data-testid="input-description" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className={lbl}>Category</label><select className={inp} value={f.category} onChange={(e) => set("category", e.target.value)} data-testid="select-category">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className={lbl}>Condition</label><input className={inp} value={f.condition} onChange={(e) => set("condition", e.target.value)} required placeholder="PSA 9 / Mint / VG+" data-testid="input-condition" /></div>
      </div>
      <div>
        <label className={lbl}>Photo URLs ({f.imageUrls.length}/10)</label>
        <div className="space-y-2">
          {f.imageUrls.map((u, i) => (
            <div key={i} className="flex gap-2">
              <input className={inp} value={u} onChange={(e) => { const n = [...f.imageUrls]; n[i] = e.target.value; set("imageUrls", n); }} required placeholder="/images/watch.png" data-testid={`input-image-${i}`} />
              {f.imageUrls.length > 1 && <button type="button" onClick={() => set("imageUrls", f.imageUrls.filter((_, j) => j !== i))} className="px-2 text-muted-foreground hover:text-destructive" data-testid={`button-remove-image-${i}`}><X className="h-4 w-4" /></button>}
            </div>
          ))}
          {f.imageUrls.length < 10 && <button type="button" onClick={() => set("imageUrls", [...f.imageUrls, ""])} className="text-xs font-semibold text-primary" data-testid="button-add-image">+ Add photo</button>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className={lbl}>Starting price (USD)</label><input className={inp + " tabular"} inputMode="decimal" value={f.start} onChange={(e) => set("start", e.target.value)} required placeholder="250.00" data-testid="input-starting-price" /></div>
        <div><label className={lbl}>Hidden reserve (optional)</label><input className={inp + " tabular"} inputMode="decimal" value={f.reserve} onChange={(e) => set("reserve", e.target.value)} placeholder="Never shown" data-testid="input-reserve" /></div>
      </div>
      <div><label className={lbl}>Hammer time</label><input type="datetime-local" className={inp + " tabular"} value={f.endsAt} onChange={(e) => set("endsAt", e.target.value)} required data-testid="input-ends-at" /></div>
      <button disabled={busy} className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-60" data-testid="button-submit-listing">{busy ? "Saving" : cta}</button>
    </form>
  );
}

const toPayload = (f: Form) => ({
  title: f.title, description: f.description, category: f.category, condition: f.condition,
  imageUrls: f.imageUrls.map((s) => s.trim()).filter(Boolean),
  startingPriceCents: Math.round(Number(f.start) * 100),
  reservePriceCents: f.reserve ? Math.round(Number(f.reserve) * 100) : null,
  endsAt: new Date(f.endsAt).toISOString(),
});

function EditDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useGetAuction(id, { query: { enabled: !!id, queryKey: getGetAuctionQueryKey(id) } });
  const u = useUpdateAuction();
  const a = q.data;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle className="font-display text-2xl">Edit lot</DialogTitle></DialogHeader>
        {!a ? <Skeleton className="h-96" /> : (
          <ListingForm cta="Save changes" busy={u.isPending} initial={{ title: a.title, description: a.description, category: a.category, condition: a.condition, imageUrls: a.imageUrls, start: (a.startingPriceCents / 100).toFixed(2), reserve: a.reservePriceCents ? (a.reservePriceCents / 100).toFixed(2) : "", endsAt: new Date(new Date(a.endsAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) }}
            onSubmit={(f) => u.mutate({ id, data: toPayload(f) }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getListAuctionsQueryKey() }); qc.invalidateQueries({ queryKey: getGetAuctionQueryKey(id) }); toast({ title: "Lot updated" }); onClose(); }, onError: (e) => toast({ title: "Update failed", description: errMsg(e), variant: "destructive" }) })} />
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Sell() {
  const { user, isLoading } = useMe();
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateAuction();
  const cancel = useCancelAuction();
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const params = { sellerId: user?.id ?? 0, sort: "newest" };
  const mine = useListAuctions(params, { query: { enabled: !!user, queryKey: getListAuctionsQueryKey(params) } });

  if (isLoading) return <Skeleton className="h-96" />;
  if (!user) return <NeedAuth />;

  const doCancel = (a: AuctionSummary) => {
    if (!confirm(`Withdraw "${a.title}"? This cannot be undone.`)) return;
    cancel.mutate({ id: a.id }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getListAuctionsQueryKey() }); toast({ title: "Lot withdrawn" }); }, onError: (e) => toast({ title: "Couldn't cancel", description: errMsg(e), variant: "destructive" }) });
  };

  return (
    <div>
      <PageHead kicker="Seller studio" title="Consign a lot.">
        {user.sellerVerified && <span className="flex items-center gap-2 text-sm text-[hsl(168_45%_30%)]" data-testid="status-seller-verified"><ShieldCheck className="h-4 w-4" /> Verified · {user.sellerConnectId}</span>}
      </PageHead>
      {!user.sellerVerified ? <Verify /> : (
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
          <div className="rounded-md border border-card-border bg-card p-6">
            <h2 className="font-display mb-5 flex items-center gap-2 text-2xl"><Plus className="h-5 w-5 text-primary" /> New listing</h2>
            <ListingForm key={formKey} initial={blank()} cta="Open the lot" busy={create.isPending}
              onSubmit={(f) => create.mutate({ data: toPayload(f) }, { onSuccess: (a) => { qc.invalidateQueries({ queryKey: getListAuctionsQueryKey() }); setFormKey((k) => k + 1); toast({ title: "Lot is live", description: a.title }); }, onError: (e) => toast({ title: "Couldn't list", description: errMsg(e), variant: "destructive" }) })} />
          </div>
          <div>
            <h2 className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground mb-4">Your consignments</h2>
            {mine.isLoading ? <Skeleton className="h-40" /> : !mine.data?.length ? (
              <Empty icon={<Package className="h-6 w-6" />} title="Nothing on the block" body="Your first lot will appear here. You can edit or withdraw it any time before the first paddle goes up." />
            ) : (
              <ul className="space-y-3">
                {mine.data.map((a) => (
                  <li key={a.id} className="flex gap-4 rounded-md border border-card-border bg-card p-3" data-testid={`row-listing-${a.id}`}>
                    <img src={a.primaryImageUrl} alt="" className="h-20 w-20 rounded-sm object-cover" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/auctions/${a.id}`} className="font-display line-clamp-1 text-lg hover:text-primary">{a.title}</Link>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="tabular font-semibold text-foreground">{money(a.currentPriceCents)}</span>
                        <span>{a.bidCount} bids</span>
                        {a.status === "live" ? <Countdown endsAt={a.endsAt} /> : <span className="uppercase">{a.status.replace("_", " ")}</span>}
                        <ReserveBadge hasReserve={a.hasReserve} reserveMet={a.reserveMet} />
                      </div>
                      {a.status === "live" && a.bidCount === 0 && (
                        <div className="mt-2 flex gap-3 text-xs">
                          <button onClick={() => setEditing(a.id)} className="flex items-center gap-1 font-semibold text-primary" data-testid={`button-edit-${a.id}`}><Pencil className="h-3 w-3" /> Edit</button>
                          <button onClick={() => doCancel(a)} className="flex items-center gap-1 font-semibold text-destructive" data-testid={`button-cancel-${a.id}`}><Ban className="h-3 w-3" /> Withdraw</button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {editing && <EditDialog id={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
