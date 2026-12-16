import { useState } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { MailCheck, KeyRound, ShieldCheck, Download, Trash2 } from "lucide-react";
import {
  useVerifyUserEmail,
  useToggleTwoFactor,
  useRequestPasswordReset,
  useResetUserPassword,
  useExportUserData,
  getExportUserDataQueryKey,
  useDeleteUserAccount,
  getGetCurrentUserQueryKey,
} from "@workspace/api-client-react";
import { useMe } from "@/components/shell";
import { PageHead, NeedAuth } from "@/components/bits";
import { errMsg, fmtDate } from "@/lib/bp";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";

const inp = "w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary";

export function getConsent() {
  try { return JSON.parse(localStorage.getItem("bp-cookies") ?? "null") as { analytics: boolean; marketing: boolean } | null; } catch { return null; }
}
export function setConsent(c: { analytics: boolean; marketing: boolean }) { localStorage.setItem("bp-cookies", JSON.stringify(c)); }

function Card({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-card-border bg-card p-6">
      <h2 className="font-display flex items-center gap-2 text-xl"><span className="text-primary">{icon}</span>{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function Account() {
  const { user, isLoading } = useMe();
  const qc = useQueryClient();
  const [, setLoc] = useLocation();
  const { toast } = useToast();
  const verify = useVerifyUserEmail();
  const tfa = useToggleTwoFactor();
  const reqReset = useRequestPasswordReset();
  const reset = useResetUserPassword();
  const exp = useExportUserData({ query: { queryKey: getExportUserDataQueryKey(), enabled: false } });
  const del = useDeleteUserAccount();
  const [token, setToken] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [rt, setRt] = useState({ token: "", newPassword: "" });
  const [confirmDel, setConfirmDel] = useState("");
  const [consent, setC] = useState(() => getConsent() ?? { analytics: false, marketing: false });
  const fail = (t: string) => (e: unknown) => toast({ title: t, description: errMsg(e), variant: "destructive" });
  const refreshMe = () => qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });

  if (isLoading) return <Skeleton className="h-96" />;
  if (!user) return <NeedAuth />;

  const doExport = async () => {
    const r = await exp.refetch();
    if (r.data) {
      const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `bidpulse-export-${user.username}.json`;
      a.click();
      toast({ title: "Export ready", description: `${r.data.bidsCount} bids, ${r.data.ordersCount} orders, ${r.data.ledgerEntriesCount} ledger rows.` });
    } else if (r.error) fail("Export failed")(r.error);
  };

  return (
    <div>
      <PageHead kicker={`@${user.username} · ${user.role}`} title="Security & privacy.">
        <div className="text-xs text-muted-foreground">Member since {fmtDate(user.createdAt)}</div>
      </PageHead>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card icon={<MailCheck className="h-5 w-5" />} title="Email verification">
          {user.emailVerified ? <p className="text-sm text-[hsl(168_45%_30%)]" data-testid="status-email-verified">{user.email} is verified.</p> : (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); verify.mutate({ data: { token } }, { onSuccess: () => { refreshMe(); toast({ title: "Email verified" }); }, onError: fail("Invalid token") }); }}>
              <input className={inp + " tabular"} placeholder={user.verificationTokenHint ? `Demo token: ${user.verificationTokenHint}` : "Verification token"} value={token} onChange={(e) => setToken(e.target.value)} required data-testid="input-verify-token" />
              <button className="rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground" data-testid="button-verify-email">Verify</button>
            </form>
          )}
        </Card>
        <Card icon={<ShieldCheck className="h-5 w-5" />} title="Two-factor authentication">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Ask for a 6-digit code at sign-in.</p>
            <Switch checked={user.twoFactorEnabled} disabled={tfa.isPending} onCheckedChange={(v) => tfa.mutate({ data: { enabled: v, code: code || null } }, { onSuccess: (r) => { setSecret(r.demoTotpSecret ?? null); refreshMe(); toast({ title: r.twoFactorEnabled ? "2FA on" : "2FA off" }); }, onError: fail("2FA change failed") })} data-testid="switch-2fa" />
          </div>
          {user.twoFactorEnabled && <input className={inp + " mt-3 tabular"} placeholder="Current code (required to disable)" value={code} onChange={(e) => setCode(e.target.value)} data-testid="input-2fa-code" />}
          {secret && <p className="tabular mt-3 rounded-sm bg-secondary p-2 text-xs" data-testid="text-totp-secret">Demo TOTP secret: {secret}</p>}
        </Card>
        <Card icon={<KeyRound className="h-5 w-5" />} title="Password reset">
          <button onClick={() => reqReset.mutate({ data: { email: user.email } }, { onSuccess: (r) => { if (r.resetTokenHint) setRt((x) => ({ ...x, token: r.resetTokenHint ?? "" })); toast({ title: "Reset requested", description: r.message }); }, onError: fail("Request failed") })} className="text-sm font-semibold text-primary" data-testid="button-request-reset">Email me a reset token</button>
          <form className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); reset.mutate({ data: rt }, { onSuccess: (r) => { setRt({ token: "", newPassword: "" }); toast({ title: "Password changed", description: r.message }); }, onError: fail("Reset failed") }); }}>
            <input className={inp + " tabular"} placeholder="Token" value={rt.token} onChange={(e) => setRt({ ...rt, token: e.target.value })} required data-testid="input-reset-token" />
            <input type="password" className={inp} placeholder="New password" minLength={8} value={rt.newPassword} onChange={(e) => setRt({ ...rt, newPassword: e.target.value })} required data-testid="input-new-password" />
            <button className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-reset-password">Set</button>
          </form>
        </Card>
        <Card icon={<Download className="h-5 w-5" />} title="Your data">
          <p className="text-sm text-muted-foreground">Download everything we hold on you as JSON. Ledger rows are retained for financial compliance even after deletion.</p>
          <button onClick={doExport} disabled={exp.isFetching} className="mt-3 rounded-md border border-border px-4 py-2 text-sm font-semibold" data-testid="button-export-data">{exp.isFetching ? "Preparing" : "Export my data"}</button>
        </Card>
      </div>

      <section id="cookies" className="mt-5 rounded-md border border-card-border bg-card p-6">
        <h2 className="font-display text-xl">Cookie consent</h2>
        <div className="mt-4 space-y-3 text-sm">
          <div className="flex items-center justify-between"><span>Strictly necessary <span className="text-muted-foreground">(session, CSRF)</span></span><Switch checked disabled /></div>
          <div className="flex items-center justify-between"><span>Analytics</span><Switch checked={consent.analytics} onCheckedChange={(v) => { const c = { ...consent, analytics: v }; setC(c); setConsent(c); }} data-testid="switch-analytics" /></div>
          <div className="flex items-center justify-between"><span>Marketing</span><Switch checked={consent.marketing} onCheckedChange={(v) => { const c = { ...consent, marketing: v }; setC(c); setConsent(c); }} data-testid="switch-marketing" /></div>
        </div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section id="privacy" className="rounded-md border border-card-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <h2 className="font-display mb-3 text-xl text-foreground">Privacy Policy</h2>
          <p>We collect what an auction house needs: identity for age and seller checks, payment references via Stripe, bids, and shipping addresses. Bidder names are masked to other collectors. We never sell personal data.</p>
          <p className="mt-2">You may export or delete your data at any time. Financial ledger records are retained for seven years under anti-money-laundering obligations.</p>
        </section>
        <section id="terms" className="rounded-md border border-card-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <h2 className="font-display mb-3 text-xl text-foreground">Terms of Service</h2>
          <p>You must be 18 or older. Every bid is binding and backed by held credit. Bids in the final two minutes extend the lot by two minutes. Sellers ship within five days; payouts release on buyer confirmation minus the platform fee. Shill bidding results in suspension.</p>
        </section>
      </div>

      <section className="mt-5 rounded-md border border-destructive/30 bg-destructive/[0.03] p-6">
        <h2 className="font-display flex items-center gap-2 text-xl text-destructive"><Trash2 className="h-5 w-5" /> Delete account</h2>
        <p className="mt-2 text-sm text-muted-foreground">Type <b className="tabular">{user.username}</b> to confirm. Open bids and orders must be settled first.</p>
        <div className="mt-3 flex gap-2">
          <input className={inp} value={confirmDel} onChange={(e) => setConfirmDel(e.target.value)} data-testid="input-confirm-delete" />
          <button disabled={confirmDel !== user.username || del.isPending} onClick={() => del.mutate(undefined, { onSuccess: () => { qc.clear(); setLoc("/auth"); }, onError: fail("Couldn't delete") })} className="rounded-md bg-destructive px-5 text-sm font-semibold text-destructive-foreground disabled:opacity-40" data-testid="button-delete-account">Delete</button>
        </div>
      </section>
    </div>
  );
}
