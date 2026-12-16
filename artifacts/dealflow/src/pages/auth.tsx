import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowRight, FlaskConical, MailX } from 'lucide-react';
import { useCreateWorkspace, type Session } from '@workspace/api-client-react';
import { AuthLayout, Notice } from '@/components/auth-layout';
import { Field } from '@/components/kit';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuthFlow, useScopedReset, errMsg, readHashToken } from '@/lib/session';

function DemoButton({ session }: { session: Session }) {
  const { run, isPending } = useAuthFlow();
  const [, setLoc] = useLocation();
  const [err, setErr] = useState('');
  if (!session.demoAvailable) return null;
  return (
    <div className="mt-6">
      <div className="relative my-6 text-center text-[11px] uppercase tracking-[0.16em] text-muted-foreground num">
        <span className="relative z-10 bg-background px-3">or look around first</span>
        <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
      </div>
      <button
        type="button"
        disabled={isPending}
        onClick={async () => {
          setErr('');
          try { await run('demo'); setLoc('/'); } catch (e) { setErr(errMsg(e)); }
        }}
        className="group flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3.5 text-left lift press disabled:opacity-60"
        data-testid="button-explore-demo"
      >
        <span className="flex size-9 items-center justify-center rounded-md bg-sidebar text-[hsl(14_88%_66%)]"><FlaskConical className="size-4" /></span>
        <span className="flex-1">
          <span className="block text-sm font-medium">{isPending ? 'Preparing your sample workspace...' : 'Explore demo'}</span>
          <span className="block text-[12px] text-muted-foreground">A private, seeded workspace only you can see. No signup.</span>
        </span>
        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
      </button>
      {err && <p className="mt-2 text-[13px] text-destructive">{err}</p>}
    </div>
  );
}

export function LoginPage({ session }: { session: Session }) {
  const { run, isPending } = useAuthFlow();
  const [, setLoc] = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try { await run('login', { email: email.trim(), password }); setLoc('/'); } catch (x) { setErr(errMsg(x, 'Email or password did not match.')); }
  };
  return (
    <AuthLayout title="Welcome back" sub={<>New here? <Link href="/signup" className="text-primary underline-offset-4 hover:underline" data-testid="link-signup">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" data-testid="form-login">
        <Field label="Work email" htmlFor="email"><Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-email" /></Field>
        <Field label="Password" htmlFor="pw">
          <Input id="pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="input-password" />
        </Field>
        <div className="flex justify-end -mt-1"><Link href="/forgot-password" className="text-[12px] text-muted-foreground hover:text-foreground" data-testid="link-forgot">Forgot password?</Link></div>
        {err && <Notice tone="error">{err}</Notice>}
        <Button type="submit" className="w-full h-10 press" disabled={isPending} data-testid="button-login">{isPending ? 'Signing in...' : 'Sign in'}</Button>
      </form>
      <DemoButton session={session} />
    </AuthLayout>
  );
}

export function SignupPage({ session }: { session: Session }) {
  const { run, isPending } = useAuthFlow();
  const [, setLoc] = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (password.length < 12) return setErr('Use at least 12 characters for your password.');
    if (!terms) return setErr('Please accept the terms and privacy notice to continue.');
    try { await run('signup', { email: email.trim(), password, acceptedTerms: true }); setLoc('/verify'); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <AuthLayout title="Start your workspace" sub={<>Already have an account? <Link href="/login" className="text-primary underline-offset-4 hover:underline" data-testid="link-login">Sign in</Link></>}>
      {!session.emailAvailable && (
        <div className="mb-5"><Notice>Email delivery is not connected, so new account signup is unavailable. No account or verification email will be created. To try DealFlow right now, explore the demo.</Notice></div>
      )}
      <form onSubmit={submit} className="space-y-4" data-testid="form-signup">
        <Field label="Work email" htmlFor="email"><Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-email" /></Field>
        <Field label="Password" htmlFor="pw" hint="At least 12 characters.">
          <Input id="pw" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="input-password" />
        </Field>
        <label className="flex items-start gap-2.5 text-[13px] text-muted-foreground">
          <Checkbox checked={terms} onCheckedChange={(v) => setTerms(v === true)} className="mt-0.5" data-testid="checkbox-terms" />
          <span>I agree to the <Link href="/terms" className="text-foreground underline underline-offset-2">terms</Link> and <Link href="/privacy" className="text-foreground underline underline-offset-2">privacy notice</Link>.</span>
        </label>
        {err && <Notice tone="error">{err}</Notice>}
        <Button type="submit" className="w-full h-10 press" disabled={isPending || !session.emailAvailable} data-testid="button-signup">{isPending ? 'Creating account...' : 'Create account'}</Button>
      </form>
      <DemoButton session={session} />
    </AuthLayout>
  );
}

export function VerifyPage({ session }: { session: Session }) {
  const { run, isPending } = useAuthFlow();
  const [, setLoc] = useLocation();
  const [state, setState] = useState<{ tone: 'info' | 'error' | 'ok'; msg: string } | null>(null);
  const tried = useRef(false);
  const token = readHashToken();

  useEffect(() => {
    if (!token || tried.current) return;
    tried.current = true;
    run('verify', { token })
      .then(() => { setState({ tone: 'ok', msg: 'Email verified. Taking you to your workspace.' }); window.history.replaceState(null, '', window.location.pathname); setTimeout(() => setLoc('/'), 700); })
      .catch((e) => setState({ tone: 'error', msg: errMsg(e, 'This verification link is invalid or has expired.') }));
  }, [token, run, setLoc]);

  return (
    <AuthLayout title={token ? 'Verifying your email' : 'Verify your email'} sub={session.user?.email ? <>Signed in as <span className="text-foreground">{session.user.email}</span></> : undefined}>
      <div className="space-y-4">
        {state && <Notice tone={state.tone}>{state.msg}</Notice>}
        {!token && !session.emailAvailable && (
          <div className="rounded-lg border border-border bg-card p-5">
            <MailX className="mb-3 size-5 text-primary" />
            <h3 className="font-display text-lg font-semibold">Verification email cannot be sent</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
              This deployment does not have an email provider connected. Your account was created, but we have not sent anything and will not pretend otherwise. Once the operator configures email, you can request a verification link here.
            </p>
          </div>
        )}
        {!token && session.emailAvailable && <Notice>We sent a verification link to your inbox. Open it on this device to continue.</Notice>}
        {!token && (
          <Button
            variant="outline"
            className="w-full press"
            disabled={!session.emailAvailable || isPending}
            onClick={async () => { try { const r = await run('resend'); setState({ tone: 'ok', msg: r.message }); } catch (e) { setState({ tone: 'error', msg: errMsg(e) }); } }}
            data-testid="button-resend"
          >
            {session.emailAvailable ? 'Resend verification email' : 'Resend unavailable: email not configured'}
          </Button>
        )}
        <Button variant="ghost" className="w-full" onClick={async () => { try { await run('logout'); } finally { setLoc('/login'); } }} data-testid="button-logout">Sign out</Button>
      </div>
    </AuthLayout>
  );
}

export function ForgotPage({ session }: { session: Session }) {
  const { run, isPending } = useAuthFlow();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ tone: 'error' | 'ok'; msg: string } | null>(null);
  return (
    <AuthLayout title="Reset your password" sub={<Link href="/login" className="text-primary hover:underline" data-testid="link-login">Back to sign in</Link>}>
      {!session.emailAvailable ? (
        <Notice>Password reset works by emailing a one-time link, and email delivery is not configured on this deployment. No reset email can be sent. If you are locked out, contact the person who operates this DealFlow instance.</Notice>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => { e.preventDefault(); try { const r = await run('forgot', { email: email.trim() }); setState({ tone: 'ok', msg: r.message }); } catch (x) { setState({ tone: 'error', msg: errMsg(x) }); } }}
          data-testid="form-forgot"
        >
          <Field label="Account email" htmlFor="email"><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-email" /></Field>
          {state && <Notice tone={state.tone}>{state.msg}</Notice>}
          <Button type="submit" className="w-full press" disabled={isPending} data-testid="button-send-reset">{isPending ? 'Sending...' : 'Send reset link'}</Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPage() {
  const { run, isPending } = useAuthFlow();
  const [, setLoc] = useLocation();
  const token = readHashToken();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [state, setState] = useState<{ tone: 'error' | 'ok'; msg: string } | null>(null);
  return (
    <AuthLayout title="Choose a new password">
      {!token ? (
        <Notice tone="error">This page needs the link from a reset email. The link is missing or incomplete. <Link href="/forgot-password" className="underline">Request a new one</Link>.</Notice>
      ) : (
        <form
          className="space-y-4"
          data-testid="form-reset"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw.length < 12) return setState({ tone: 'error', msg: 'Use at least 12 characters.' });
            if (pw !== pw2) return setState({ tone: 'error', msg: 'The two passwords do not match.' });
            try { await run('reset', { token, password: pw }); setState({ tone: 'ok', msg: 'Password updated. You can sign in now.' }); window.history.replaceState(null, '', window.location.pathname); setTimeout(() => setLoc('/login'), 900); } catch (x) { setState({ tone: 'error', msg: errMsg(x, 'This reset link is invalid or has expired.') }); }
          }}
        >
          <Field label="New password" htmlFor="pw"><Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="input-password" /></Field>
          <Field label="Repeat password" htmlFor="pw2"><Input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} data-testid="input-password-confirm" /></Field>
          {state && <Notice tone={state.tone}>{state.msg}</Notice>}
          <Button type="submit" className="w-full press" disabled={isPending} data-testid="button-reset">{isPending ? 'Saving...' : 'Set new password'}</Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function InvitePage({ session }: { session: Session }) {
  const { run, isPending } = useAuthFlow();
  const [, setLoc] = useLocation();
  const token = readHashToken();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState('');
  const accept = async (data: { email?: string; password?: string; acceptedTerms?: boolean }) => {
    setErr('');
    try { await run('accept-invite', { token, ...data }); window.history.replaceState(null, '', window.location.pathname); setLoc('/'); } catch (x) { setErr(errMsg(x, 'This invitation is invalid, revoked, already used, or expired.')); }
  };
  return (
    <AuthLayout title="Join your team" sub="Invitations are single-use and expire seven days after they are sent.">
      {!token ? (
        <Notice tone="error">The invitation link is missing its token. Ask the admin who invited you for a fresh link.</Notice>
      ) : session.authenticated ? (
        <div className="space-y-4">
          <Notice>You are signed in as <b>{session.user?.email}</b>. Accepting adds this account to the inviting workspace.</Notice>
          {err && <Notice tone="error">{err}</Notice>}
          <Button className="w-full press" disabled={isPending} onClick={() => accept({ acceptedTerms: true })} data-testid="button-accept-invite">{isPending ? 'Joining...' : 'Accept invitation'}</Button>
        </div>
      ) : (
        <form className="space-y-4" data-testid="form-invite" onSubmit={(e) => { e.preventDefault(); if (!terms) return setErr('Please accept the terms to continue.'); void accept({ email: email.trim(), password: pw, acceptedTerms: true }); }}>
          <Field label="Invited email" htmlFor="email"><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-email" /></Field>
          <Field label="Password" htmlFor="pw" hint="Create one, or use your existing password if you already have an account."><Input id="pw" type="password" required value={pw} onChange={(e) => setPw(e.target.value)} data-testid="input-password" /></Field>
          <label className="flex items-start gap-2.5 text-[13px] text-muted-foreground">
            <Checkbox checked={terms} onCheckedChange={(v) => setTerms(v === true)} className="mt-0.5" data-testid="checkbox-terms" />
            <span>I agree to the <Link href="/terms" className="text-foreground underline">terms</Link> and <Link href="/privacy" className="text-foreground underline">privacy notice</Link>.</span>
          </label>
          {err && <Notice tone="error">{err}</Notice>}
          <Button type="submit" className="w-full press" disabled={isPending} data-testid="button-accept-invite">{isPending ? 'Joining...' : 'Accept and join'}</Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function OnboardingPage({ session }: { session: Session }) {
  const create = useCreateWorkspace();
  const reset = useScopedReset();
  const [, setLoc] = useLocation();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  return (
    <AuthLayout title="Name your workspace" sub="This is where your team's companies, contacts and pipeline will live. It starts empty, on purpose.">
      <form
        className="space-y-4"
        data-testid="form-onboarding"
        onSubmit={(e) => {
          e.preventDefault();
          setErr('');
          if (!name.trim()) return setErr('Give your workspace a name.');
          create.mutate({ data: { name: name.trim() } }, { onSuccess: async () => { await reset(); setLoc('/'); }, onError: (x) => setErr(errMsg(x)) });
        }}
      >
        <Field label="Workspace name" htmlFor="ws" hint="Usually your company or team name. You can't rename it later from here, so pick one you like.">
          <Input id="ws" autoFocus maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Harbor & Pine Sales" data-testid="input-workspace-name" />
        </Field>
        {err && <Notice tone="error">{err}</Notice>}
        <Button type="submit" className="w-full h-10 press" disabled={create.isPending} data-testid="button-create-workspace">{create.isPending ? 'Setting up...' : 'Create workspace'}</Button>
        <p className="text-center text-[12px] text-muted-foreground">Signed in as {session.user?.email}</p>
      </form>
    </AuthLayout>
  );
}
