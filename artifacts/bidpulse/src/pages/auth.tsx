import { useState } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useLoginUser,
  useSignupUser,
  useVerifyUserEmail,
  useRequestPasswordReset,
  useResetUserPassword,
  getGetCurrentUserQueryKey,
} from "@workspace/api-client-react";
import { errMsg } from "@/lib/bp";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup" | "verify" | "forgot";
const inp = "w-full rounded-md border border-input bg-background px-3 py-3 text-sm outline-none focus:border-primary";
const lbl = "mb-1.5 block text-[10px] uppercase tracking-[0.22em] text-muted-foreground";
const DEMO = [["buyer@bidpulse.io", "Collector"], ["seller@bidpulse.io", "Consignor"], ["admin@bidpulse.io", "Trust desk"]];

const age = (dob: string) => {
  const d = new Date(dob), n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--;
  return a;
};

export default function Auth() {
  const [mode, setMode] = useState<Mode>("signin");
  const [, setLoc] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const login = useLoginUser();
  const signup = useSignupUser();
  const verify = useVerifyUserEmail();
  const reqReset = useRequestPasswordReset();
  const reset = useResetUserPassword();
  const [li, setLi] = useState({ email: "", password: "", totpCode: "" });
  const [need2fa, setNeed2fa] = useState(false);
  const [su, setSu] = useState({ email: "", password: "", username: "", fullName: "", dateOfBirth: "", acceptedTerms: false });
  const [token, setToken] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [fp, setFp] = useState({ email: "", token: "", newPassword: "" });
  const [fpSent, setFpSent] = useState(false);
  const fail = (t: string) => (e: unknown) => toast({ title: t, description: errMsg(e), variant: "destructive" });
  const done = () => { qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); setLoc("/"); };

  const doLogin = (email = li.email, password = li.password) =>
    login.mutate({ data: { email, password, totpCode: li.totpCode || null } }, {
      onSuccess: (r) => { if (r.requiresTwoFactor) { setNeed2fa(true); toast({ title: "Enter your 2FA code" }); return; } toast({ title: `Welcome back, ${r.user.username}` }); done(); },
      onError: fail("Sign-in failed"),
    });

  const tooYoung = !!su.dateOfBirth && age(su.dateOfBirth) < 18;

  return (
    <div className="-mx-4 -my-8 md:-mx-8 md:-my-12 grid min-h-[calc(100dvh-4rem)] lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-sidebar lg:block">
        <img src={`${import.meta.env.BASE_URL}images/watch.png`} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-t from-sidebar via-sidebar/40 to-transparent" />
        <div className="absolute bottom-0 p-12 text-sidebar-foreground">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.3em] text-sidebar-primary"><span className="live-dot" /> Lot 001 closing</div>
          <h2 className="font-display mt-4 text-5xl leading-tight">The room is warm.<br />Take your paddle.</h2>
          <p className="mt-4 max-w-sm text-sm text-sidebar-foreground/70">Server-timed closes, masked bidders, escrowed payment. Built for people who know what a tropical dial is worth.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md rise">
          <div className="mb-8 flex gap-5 border-b border-border text-sm">
            {([["signin", "Sign in"], ["signup", "Join"], ["verify", "Verify email"], ["forgot", "Reset"]] as const).map(([m, l]) => (
              <button key={m} onClick={() => setMode(m)} className={cn("-mb-px border-b-2 pb-3", mode === m ? "border-primary text-foreground" : "border-transparent text-muted-foreground")} data-testid={`tab-${m}`}>{l}</button>
            ))}
          </div>

          {mode === "signin" && (
            <>
              <h1 className="font-display text-4xl">Welcome back.</h1>
              <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); doLogin(); }}>
                <div><label className={lbl}>Email</label><input type="email" className={inp} value={li.email} onChange={(e) => setLi({ ...li, email: e.target.value })} required data-testid="input-email" /></div>
                <div><label className={lbl}>Password</label><input type="password" className={inp} value={li.password} onChange={(e) => setLi({ ...li, password: e.target.value })} required data-testid="input-password" /></div>
                {need2fa && <div><label className={lbl}>Authenticator code</label><input className={inp + " tabular tracking-[0.4em]"} maxLength={6} value={li.totpCode} onChange={(e) => setLi({ ...li, totpCode: e.target.value.replace(/\D/g, "") })} data-testid="input-totp" /></div>}
                <button disabled={login.isPending} className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground transition active:scale-[0.98] disabled:opacity-60" data-testid="button-login">{login.isPending ? "Checking paddle" : "Sign in"}</button>
              </form>
              <div className="mt-8 rounded-md border border-dashed border-border p-4">
                <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Demo paddles · Password123!</div>
                <div className="mt-3 grid gap-2">
                  {DEMO.map(([e, r]) => (
                    <button key={e} onClick={() => { setLi({ email: e, password: "Password123!", totpCode: "" }); doLogin(e, "Password123!"); }} className="flex items-center justify-between rounded-sm bg-secondary px-3 py-2 text-left text-sm transition hover:bg-primary hover:text-primary-foreground" data-testid={`button-demo-${r.split(" ")[0].toLowerCase()}`}>
                      <span className="tabular">{e}</span><span className="text-[10px] uppercase tracking-widest opacity-70">{r}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {mode === "signup" && (
            <>
              <h1 className="font-display text-4xl">Join the room.</h1>
              <p className="mt-1 text-sm text-muted-foreground">BidPulse is strictly 18+. Bids are binding.</p>
              <form className="mt-6 space-y-3" onSubmit={(e) => { e.preventDefault(); if (tooYoung) return; signup.mutate({ data: su }, { onSuccess: (r) => { setHint(r.verificationTokenHint ?? null); setToken(r.verificationTokenHint ?? ""); qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); setMode("verify"); toast({ title: "Account created", description: "Verify your email to start bidding." }); }, onError: fail("Signup failed") }); }}>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className={lbl}>Full name</label><input className={inp} value={su.fullName} onChange={(e) => setSu({ ...su, fullName: e.target.value })} required minLength={2} data-testid="input-fullname" /></div>
                  <div><label className={lbl}>Username</label><input className={inp} value={su.username} onChange={(e) => setSu({ ...su, username: e.target.value })} required minLength={3} maxLength={32} data-testid="input-username" /></div>
                </div>
                <div><label className={lbl}>Email</label><input type="email" className={inp} value={su.email} onChange={(e) => setSu({ ...su, email: e.target.value })} required data-testid="input-signup-email" /></div>
                <div><label className={lbl}>Password (8+)</label><input type="password" className={inp} value={su.password} onChange={(e) => setSu({ ...su, password: e.target.value })} required minLength={8} data-testid="input-signup-password" /></div>
                <div><label className={lbl}>Date of birth</label><input type="date" className={inp + " tabular"} value={su.dateOfBirth} onChange={(e) => setSu({ ...su, dateOfBirth: e.target.value })} required data-testid="input-dob" />{tooYoung && <p className="mt-1 text-xs text-destructive" data-testid="text-age-error">You must be 18 or older to bid on BidPulse.</p>}</div>
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-[hsl(var(--primary))]" checked={su.acceptedTerms} onChange={(e) => setSu({ ...su, acceptedTerms: e.target.checked })} required data-testid="checkbox-terms" /> <span>I accept the Terms of Service and Privacy Policy, and confirm I am 18+.</span></label>
                <button disabled={signup.isPending || tooYoung} className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-60" data-testid="button-signup">{signup.isPending ? "Issuing paddle" : "Create account"}</button>
              </form>
            </>
          )}

          {mode === "verify" && (
            <>
              <h1 className="font-display text-4xl">Check your inbox.</h1>
              <p className="mt-1 text-sm text-muted-foreground">Paste the verification token we sent.</p>
              {hint && <p className="tabular mt-3 rounded-sm bg-secondary p-2 text-xs" data-testid="text-token-hint">Demo token: {hint}</p>}
              <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); verify.mutate({ data: { token } }, { onSuccess: () => { toast({ title: "Email verified" }); done(); }, onError: fail("Verification failed") }); }}>
                <input className={inp + " tabular"} value={token} onChange={(e) => setToken(e.target.value)} required placeholder="Token" data-testid="input-verify-token" />
                <button disabled={verify.isPending} className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground" data-testid="button-verify">Verify</button>
              </form>
            </>
          )}

          {mode === "forgot" && (
            <>
              <h1 className="font-display text-4xl">Lost your paddle?</h1>
              {!fpSent ? (
                <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); reqReset.mutate({ data: { email: fp.email } }, { onSuccess: (r) => { setFpSent(true); setFp((x) => ({ ...x, token: r.resetTokenHint ?? "" })); toast({ title: r.message }); }, onError: fail("Request failed") }); }}>
                  <input type="email" className={inp} placeholder="Email" value={fp.email} onChange={(e) => setFp({ ...fp, email: e.target.value })} required data-testid="input-forgot-email" />
                  <button disabled={reqReset.isPending} className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground" data-testid="button-request-reset">Send reset token</button>
                </form>
              ) : (
                <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); reset.mutate({ data: { token: fp.token, newPassword: fp.newPassword } }, { onSuccess: () => { toast({ title: "Password reset", description: "Sign in with your new password." }); setFpSent(false); setMode("signin"); }, onError: fail("Reset failed") }); }}>
                  <input className={inp + " tabular"} placeholder="Reset token" value={fp.token} onChange={(e) => setFp({ ...fp, token: e.target.value })} required data-testid="input-reset-token" />
                  <input type="password" className={inp} placeholder="New password" minLength={8} value={fp.newPassword} onChange={(e) => setFp({ ...fp, newPassword: e.target.value })} required data-testid="input-new-password" />
                  <button disabled={reset.isPending} className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground" data-testid="button-reset">Set new password</button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
