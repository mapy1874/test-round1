import { type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { initials } from '@/lib/format';

export function PageHeader({ eyebrow, title, children, sub }: { eyebrow?: string; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between pb-5 mb-6 border-b border-border rise">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="font-display text-[30px] leading-[1.05] md:text-[36px] font-semibold text-foreground" data-testid="text-page-title">{title}</h1>
        {sub && <p className="mt-1.5 text-sm text-muted-foreground max-w-xl">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Monogram({ name, className, tone = 'ink' }: { name?: string | null; className?: string; tone?: 'ink' | 'vermilion' | 'soft' }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tracking-wide num size-6',
        tone === 'ink' && 'bg-sidebar text-sidebar-foreground',
        tone === 'vermilion' && 'bg-primary text-primary-foreground',
        tone === 'soft' && 'bg-secondary text-secondary-foreground',
        className,
      )}
      title={name ?? undefined}
    >
      {initials(name)}
    </span>
  );
}

export function EmptyState({ icon, title, body, children, className }: { icon: ReactNode; title: string; body: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-lg border border-dashed border-border bg-card/60 px-6 py-14 text-center rise', className)} data-testid="state-empty">
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full border border-border bg-background text-primary [&_svg]:size-5">{icon}</div>
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-10 text-center rise" data-testid="state-error">
      <AlertTriangle className="mx-auto mb-3 size-6 text-destructive" />
      <h3 className="font-display text-lg font-semibold">This page did not load</h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{message ?? 'The server did not respond as expected. Your data is safe.'}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4 press" onClick={onRetry} data-testid="button-retry">
          <RotateCw /> Try again
        </Button>
      )}
    </div>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-[12px] font-medium text-foreground/80">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function StageDot({ color, className }: { color?: string; className?: string }) {
  return <span className={cn('inline-block size-2 rounded-full shrink-0', className)} style={{ background: color || 'hsl(var(--muted-foreground))' }} />;
}

export function Wordmark({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <rect x="1" y="1" width="22" height="22" rx="5" fill="hsl(var(--primary))" />
        <path d="M6 7h5.5a5 5 0 0 1 0 10H6z" fill="none" stroke="hsl(38 60% 98%)" strokeWidth="2.2" />
        <path d="M13 12h5" stroke="hsl(38 60% 98%)" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className={cn('font-display text-[19px] font-semibold tracking-tight', light ? 'text-sidebar-accent-foreground' : 'text-foreground')}>DealFlow</span>
    </span>
  );
}
