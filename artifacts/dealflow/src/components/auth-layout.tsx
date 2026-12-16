import { type ReactNode } from 'react';
import { Link } from 'wouter';
import { Info } from 'lucide-react';
import { Wordmark } from '@/components/kit';

const LEDGER = [
  { stage: 'Qualified', w: 82, c: '#d9822b' },
  { stage: 'Proposal', w: 61, c: '#c9a227' },
  { stage: 'Negotiation', w: 38, c: '#2f6f73' },
  { stage: 'Won', w: 24, c: '#1f7a4d' },
];

export function AuthLayout({ children, title, sub }: { children: ReactNode; title: string; sub?: ReactNode }) {
  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-[1.05fr_1fr] bg-background grain">
      <section className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-sidebar p-12 text-sidebar-foreground ledger-lines">
        <Link href="/login" data-testid="link-brand"><Wordmark light /></Link>
        <div className="max-w-lg">
          <div className="mb-5 text-[11px] uppercase tracking-[0.18em] text-sidebar-foreground/50 num">The daily ledger for small sales teams</div>
          <h2 className="font-display text-[52px] leading-[1.02] text-sidebar-accent-foreground">
            Relationships in.<br />
            <span className="italic text-[hsl(14_88%_64%)]">Revenue out.</span>
          </h2>
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-sidebar-foreground/70">
            One shared pipeline, every company and person you sell to, and the numbers that tell you where today should go.
          </p>
          <div className="mt-10 space-y-3 rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-5" aria-hidden>
            <div className="flex justify-between text-[10px] uppercase tracking-[0.14em] text-sidebar-foreground/45 num"><span>Illustration</span><span>Stage funnel</span></div>
            {LEDGER.map((l, i) => (
              <div key={l.stage} className="flex items-center gap-3">
                <span className="w-24 text-[12px] text-sidebar-foreground/70">{l.stage}</span>
                <div className="h-2 flex-1 rounded-full bg-sidebar-border/60">
                  <div className="h-2 rounded-full grow" style={{ width: `${l.w}%`, background: l.c, animationDelay: `${0.2 + i * 0.12}s` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-5 text-[12px] text-sidebar-foreground/45">
          <Link href="/privacy" className="hover:text-sidebar-accent-foreground" data-testid="link-privacy">Privacy</Link>
          <Link href="/terms" className="hover:text-sidebar-accent-foreground" data-testid="link-terms">Terms</Link>
        </div>
      </section>
      <section className="flex flex-col items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-[400px] rise">
          <div className="mb-8 lg:hidden"><Wordmark /></div>
          <h1 className="font-display text-[34px] leading-tight font-semibold" data-testid="text-auth-title">{title}</h1>
          {sub && <div className="mt-2 text-sm text-muted-foreground">{sub}</div>}
          <div className="mt-7">{children}</div>
          <div className="mt-10 flex gap-4 text-[12px] text-muted-foreground lg:hidden">
            <Link href="/privacy" data-testid="link-privacy-m">Privacy</Link>
            <Link href="/terms" data-testid="link-terms-m">Terms</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'ok' }) {
  const cls =
    tone === 'error' ? 'border-destructive/30 bg-destructive/5 text-destructive' : tone === 'ok' ? 'border-accent-foreground/20 bg-accent text-accent-foreground' : 'border-border bg-muted/70 text-foreground/80';
  return (
    <div className={`flex gap-2.5 rounded-md border px-3.5 py-3 text-[13px] leading-relaxed ${cls}`} data-testid={`notice-${tone}`}>
      <Info className="mt-0.5 size-4 shrink-0 opacity-70" />
      <div>{children}</div>
    </div>
  );
}
