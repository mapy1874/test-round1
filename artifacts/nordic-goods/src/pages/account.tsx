import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useClerk } from "@clerk/react";
import { format } from "date-fns";
import { ChevronRight, Download, Plus, Trash2, Pencil } from "lucide-react";
import {
  useGetAccountProfile, getGetAccountProfileQueryKey, useListAccountOrders, getListAccountOrdersQueryKey,
  useGetAccountOrder, getGetAccountOrderQueryKey, useListAddresses, getListAddressesQueryKey,
  useCreateAddress, useUpdateAddress, useDeleteAddress, useExportAccountData, getExportAccountDataQueryKey, useDeleteAccount,
  useListShippingRates, type Address,
} from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { PageHead, Empty, ErrorState, btnPrimary, btnGhost, inputCls } from "@/components/layout";
import { OrderDetail, StatusPill } from "@/components/order-detail";
import { errMsg, formatMoney } from "@/lib/store";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");

function OrderView({ id, onBack }: { id: number; onBack: () => void }) {
  const { data, isLoading, isError, refetch } = useGetAccountOrder(id, { query: { enabled: !!id, queryKey: getGetAccountOrderQueryKey(id) } });
  return (
    <div>
      <button onClick={onBack} className="text-sm link-u mb-6" data-testid="button-back-orders">All orders</button>
      {isLoading ? <div className="h-72 bg-muted animate-pulse" /> : isError || !data ? <ErrorState message="Order not available." onRetry={() => refetch()} /> : <OrderDetail order={data} />}
    </div>
  );
}

function Orders() {
  const { data, isLoading, isError, refetch } = useListAccountOrders({ query: { queryKey: getListAccountOrdersQueryKey() } });
  const [sel, setSel] = useState<number | null>(null);
  if (sel) return <OrderView id={sel} onBack={() => setSel(null)} />;
  if (isLoading) return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 bg-muted animate-pulse" />)}</div>;
  if (isError) return <ErrorState message="Orders didn't load." onRetry={() => refetch()} />;
  if (!data?.length) return <Empty title="No orders, yet" body="When something finds its way home, you'll see it here with tracking." />;
  return (
    <ul className="border-t hairline">
      {data.map((o) => (
        <li key={o.id}>
          <button onClick={() => setSel(o.id)} className="w-full grid grid-cols-[1fr_auto_auto] md:grid-cols-[160px_1fr_auto_auto_20px] gap-4 items-center py-5 border-b hairline text-left hover:bg-muted/50 px-2 transition-colors group" data-testid={`row-order-${o.id}`}>
            <span className="font-mono text-sm">{o.orderNumber}</span>
            <span className="hidden md:block text-sm text-muted-foreground">{format(new Date(o.createdAt), "d MMM yyyy")} · {o.items.length} pieces</span>
            <StatusPill status={o.status} />
            <span className="tabular-nums text-sm">{formatMoney(o.totalCents, o.currency)}</span>
            <ChevronRight className="hidden md:block h-4 w-4 group-hover:translate-x-1 transition-transform" />
          </button>
        </li>
      ))}
    </ul>
  );
}

const emptyAddr = { label: "Home", fullName: "", line1: "", line2: "", postalCode: "", city: "", countryCode: "", isDefault: false };

function Addresses() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, isError, refetch } = useListAddresses({ query: { queryKey: getListAddressesQueryKey() } });
  const { data: rates } = useListShippingRates();
  const create = useCreateAddress(); const update = useUpdateAddress(); const del = useDeleteAddress();
  const [edit, setEdit] = useState<Address | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(emptyAddr);
  const [toDelete, setToDelete] = useState<Address | null>(null);
  const done = () => { qc.invalidateQueries({ queryKey: getListAddressesQueryKey() }); setOpen(false); };
  const onErr = (e: unknown) => toast({ title: "Address not saved", description: errMsg(e), variant: "destructive" });
  const openNew = () => { setEdit(null); setF(emptyAddr); setOpen(true); };
  const openEdit = (a: Address) => { setEdit(a); setF({ ...a, line2: a.line2 ?? "" }); setOpen(true); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...f, line2: f.line2 || null };
    if (edit) update.mutate({ id: edit.id, data: body }, { onSuccess: done, onError: onErr });
    else create.mutate({ data: body }, { onSuccess: done, onError: onErr });
  };
  const inp = (k: keyof typeof f, l: string, cls = "") => (
    <label className={`block ${cls}`}><span className="text-xs text-muted-foreground">{l}</span>
      <input required={k !== "line2"} value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${inputCls} mt-1`} data-testid={`input-address-${k}`} /></label>
  );
  return (
    <div>
      <div className="flex justify-end mb-4"><button onClick={openNew} className={btnGhost} data-testid="button-add-address"><Plus className="h-4 w-4" />New address</button></div>
      {isLoading ? <div className="grid md:grid-cols-2 gap-4">{[0, 1].map((i) => <div key={i} className="h-40 bg-muted animate-pulse" />)}</div> :
        isError ? <ErrorState message="Addresses didn't load." onRetry={() => refetch()} /> :
        !data?.length ? <Empty title="No saved addresses" body="Save one to check out in a few taps." /> : (
          <div className="grid md:grid-cols-2 gap-4">
            {data.map((a) => (
              <div key={a.id} className="border hairline bg-card p-5 relative" data-testid={`card-address-${a.id}`}>
                <div className="flex justify-between"><p className="font-display text-xl">{a.label}</p>{a.isDefault && <span className="eyebrow !text-primary">Default</span>}</div>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{a.fullName}<br />{a.line1}{a.line2 && `, ${a.line2}`}<br />{a.postalCode} {a.city}, {a.countryCode}</p>
                <div className="mt-4 flex gap-4 text-xs">
                  <button onClick={() => openEdit(a)} className="link-u flex items-center gap-1" data-testid={`button-edit-address-${a.id}`}><Pencil className="h-3 w-3" />Edit</button>
                  <button onClick={() => setToDelete(a)} className="link-u flex items-center gap-1 text-destructive" data-testid={`button-delete-address-${a.id}`}><Trash2 className="h-3 w-3" />Remove</button>
                </div>
              </div>
            ))}
          </div>
        )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-none bg-background">
          <DialogHeader><DialogTitle className="font-display text-3xl font-light">{edit ? "Edit address" : "New address"}</DialogTitle></DialogHeader>
          <form onSubmit={save} className="grid grid-cols-2 gap-3">
            {inp("label", "Label", "col-span-2")}{inp("fullName", "Full name", "col-span-2")}{inp("line1", "Street", "col-span-2")}{inp("line2", "Apartment (optional)", "col-span-2")}{inp("postalCode", "Postal code")}{inp("city", "City")}
            <label className="col-span-2 block"><span className="text-xs text-muted-foreground">Country</span>
              <select required value={f.countryCode} onChange={(e) => setF({ ...f, countryCode: e.target.value })} className={`${inputCls} mt-1`} data-testid="select-address-country">
                <option value="">Select</option>{rates?.map((r) => <option key={r.id} value={r.countryCode}>{r.countryName}</option>)}
              </select></label>
            <label className="col-span-2 flex items-center gap-2 text-sm"><Checkbox checked={f.isDefault} onCheckedChange={(v) => setF({ ...f, isDefault: v === true })} className="rounded-none" />Use as default</label>
            <button disabled={create.isPending || update.isPending} className={`${btnPrimary} col-span-2 mt-2`} data-testid="button-save-address">Save address</button>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent className="rounded-none">
          <AlertDialogHeader><AlertDialogTitle className="font-display text-2xl font-light">Remove “{toDelete?.label}”?</AlertDialogTitle><AlertDialogDescription>This address will no longer appear at checkout.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className="rounded-none">Keep</AlertDialogCancel>
            <AlertDialogAction className="rounded-none bg-destructive" onClick={() => toDelete && del.mutate({ id: toDelete.id }, { onSuccess: () => qc.invalidateQueries({ queryKey: getListAddressesQueryKey() }), onError: onErr })} data-testid="button-confirm-delete-address">Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Privacy() {
  const { toast } = useToast();
  const { signOut } = useClerk();
  const exp = useExportAccountData({ query: { enabled: false, queryKey: getExportAccountDataQueryKey() } });
  const del = useDeleteAccount();
  const [confirm, setConfirm] = useState("");
  const [open, setOpen] = useState(false);
  const download = async () => {
    const r = await exp.refetch();
    if (r.data) {
      const url = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = `nordicgoods-export-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(url);
    } else toast({ title: "Export failed", description: errMsg(r.error), variant: "destructive" });
  };
  return (
    <div className="grid md:grid-cols-2 gap-6">
      <div className="border hairline bg-card p-6">
        <p className="eyebrow">GDPR Art. 20 · FADP Art. 28</p>
        <p className="font-display text-2xl mt-2">Take your data with you</p>
        <p className="text-sm text-muted-foreground mt-2">A JSON file with your profile, addresses and full order history.</p>
        <button onClick={download} disabled={exp.isFetching} className={`${btnGhost} mt-5`} data-testid="button-export-data"><Download className="h-4 w-4" />{exp.isFetching ? "Preparing…" : "Download export"}</button>
      </div>
      <div className="border border-destructive/30 bg-card p-6">
        <p className="eyebrow !text-destructive">GDPR Art. 17 · FADP Art. 32</p>
        <p className="font-display text-2xl mt-2">Erase your account</p>
        <p className="text-sm text-muted-foreground mt-2">We delete your profile and addresses. Invoices are kept anonymised for 10 years, as Danish bookkeeping law requires.</p>
        <button onClick={() => setOpen(true)} className="mt-5 h-11 px-5 text-sm border border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors" data-testid="button-delete-account">Delete account</button>
      </div>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="rounded-none">
          <AlertDialogHeader><AlertDialogTitle className="font-display text-2xl font-light">This can't be undone.</AlertDialogTitle>
            <AlertDialogDescription>Type DELETE to confirm permanent erasure of your NordicGoods account.</AlertDialogDescription></AlertDialogHeader>
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${inputCls} font-mono`} data-testid="input-confirm-delete" />
          <AlertDialogFooter><AlertDialogCancel className="rounded-none">Keep my account</AlertDialogCancel>
            <AlertDialogAction disabled={confirm !== "DELETE" || del.isPending} className="rounded-none bg-destructive" data-testid="button-confirm-delete-account"
              onClick={(e) => { e.preventDefault(); del.mutate(undefined, { onSuccess: () => signOut({ redirectUrl: base || "/" }), onError: (er) => toast({ title: "Could not delete", description: errMsg(er), variant: "destructive" }) }); }}>
              {del.isPending ? "Erasing…" : "Erase everything"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function Account() {
  const { data: profile } = useGetAccountProfile({ query: { queryKey: getGetAccountProfileQueryKey() } });
  const [tab, setTab] = useState<"orders" | "addresses" | "privacy">("orders");
  return (
    <div>
      <PageHead eyebrow={profile ? `Member since ${format(new Date(profile.createdAt), "MMMM yyyy")} · ${profile.preferredCurrency}` : "Your account"} title={<>Hej{profile?.fullName ? `, ${profile.fullName.split(" ")[0]}` : ""}<span className="italic text-primary">.</span></>}>
        <p className="text-muted-foreground text-sm" data-testid="text-profile-email">{profile?.email}</p>
      </PageHead>
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 mt-8 grid md:grid-cols-12 gap-10">
        <nav className="md:col-span-3 flex md:flex-col gap-1">
          {(["orders", "addresses", "privacy"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`text-left px-3 py-2.5 text-sm capitalize border-l-2 transition-colors ${tab === t ? "border-primary text-foreground bg-muted/60" : "border-transparent text-muted-foreground hover:text-foreground"}`} data-testid={`tab-${t}`}>
              {t === "privacy" ? "Data & privacy" : t}
            </button>
          ))}
        </nav>
        <div className="md:col-span-9 rise" key={tab}>
          {tab === "orders" && <Orders />}{tab === "addresses" && <Addresses />}{tab === "privacy" && <Privacy />}
        </div>
      </div>
    </div>
  );
}
