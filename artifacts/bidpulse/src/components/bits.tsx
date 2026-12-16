import { type ReactNode } from "react";
import { Link } from "wouter";
import { ShieldCheck, Lock } from "lucide-react";
import type { AuctionSummary } from "@workspace/api-client-react";
import { money, useNow, splitMs, pad } from "@/lib/bp";
import { cn } from "@/lib/utils";

export function Countdown({ endsAt, size = "sm", className }: { endsAt: string; size?: "sm" | "lg"; className?: string }) {
  const now = useNow(size === "lg" ? 100 : 500);
  const ms = new Date(endsAt).getTime() - now;
  const t = splitMs(ms);
  const urgent = ms > 0 && ms < 120_000;
  const warm = ms > 0 && ms < 3_600_000;
  if (ms <= 0) return <span className={cn("tabular uppercase tracking-widest text-muted-foreground", size === "lg" ? "text-3xl" : "text-xs", className)} data-testid="text-countdown">Closed</span>;
  if (size === "lg") {
    const cells = [...(t.d ? [[t.d, "days"]] : []), [t.h, "hrs"], [t.m, "min"], [t.s, "sec"]] as [number, string][];
    return (
      <div className={cn("flex items-end gap-2", className)} data-testid="text-countdown">
        {cells.map(([v, l], i) => (
          <div key={l} className="flex items-end gap-2">
            <div className="text-center">
              <div className={cn("tabular text-5xl md:text-6xl font-bold leading-none transition-colors", urgent ? "text-destructive" : "text-foreground")}>{pad(v)}</div>
              <div className="mt-1 text-[10px] uppercase tracking-[0.25em] text-muted-foreground">{l}</div>
            </div>
            {i < cells.length - 1 && <div className="tabular text-4xl text-muted-foreground/40 pb-5">:</div>}
          </div>
        ))}
      </div>
    );
  }
  return (
    <span className={cn("tabular text-xs font-medium", urgent ? "text-destructive" : warm ? "text-primary" : "text-foreground/80", className)} data-testid="text-countdown">
      {t.d ? `${t.d}d ` : ""}{pad(t.h)}:{pad(t.m)}:{pad(t.s)}
    </span>
  );
}

export function ReserveBadge({ hasReserve, reserveMet }: { hasReserve: boolean; reserveMet: boolean }) {
  if (!hasReserve) return <span className="text-[10px] uppercase tracking-widest text-muted-foreground">No reserve</span>;
  return (
    <span data-testid="status-reserve" className={cn("inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest", reserveMet ? "bg-[hsl(168_45%_32%/.12)] text-[hsl(168_45%_28%)]" : "bg-muted text-muted-foreground")}>
      <Lock className="h-2.5 w-2.5" /> {reserveMet ? "Reserve met" : "Reserve not met"}
    </span>
  );
}

export function AuctionCard({ a, idx = 0 }: { a: AuctionSummary; idx?: number }) {
  return (
    <Link href={`/auctions/${a.id}`} className="group rise block" style={{ animationDelay: `${idx * 60}ms` }} data-testid={`card-auction-${a.id}`}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-[hsl(36_25%_88%)]">
        <img src={a.primaryImageUrl} alt={a.title} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" loading="lazy" />
        <div className="absolute left-3 top-3 flex items-center gap-2 rounded-sm bg-background/90 px-2 py-1 backdrop-blur">
          {a.status === "live" ? <span className="live-dot" /> : null}
          <Countdown endsAt={a.endsAt} />
        </div>
        <div className="absolute right-3 top-3 rounded-sm bg-foreground/85 px-2 py-1 text-[10px] uppercase tracking-widest text-background">Lot {String(a.id).padStart(3, "0")}</div>
        {a.extendedCount > 0 && <div className="absolute bottom-3 left-3 rounded-sm bg-accent px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-accent-foreground">Extended x{a.extendedCount}</div>}
      </div>
      <div className="pt-3">
        <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          <span>{a.category}</span>
          <span>{a.condition}</span>
        </div>
        <h3 className="font-display mt-1 text-lg leading-snug line-clamp-2 group-hover:text-primary transition-colors">{a.title}</h3>
        <div className="rule-lot my-2.5" />
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{a.bidCount ? `${a.bidCount} bids` : "Opening"}</div>
            <div className="tabular text-xl font-bold" data-testid={`text-price-${a.id}`}>{money(a.currentPriceCents)}</div>
          </div>
          <div className="text-right">
            <ReserveBadge hasReserve={a.hasReserve} reserveMet={a.reserveMet} />
            <div className="mt-1 flex items-center justify-end gap-1 text-xs text-muted-foreground">
              {a.sellerVerified && <ShieldCheck className="h-3 w-3 text-[hsl(168_45%_32%)]" />}@{a.sellerUsername}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

export function PageHead({ kicker, title, children }: { kicker: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 border-b border-border pb-6 md:flex-row md:items-end md:justify-between rise">
      <div>
        <div className="text-[11px] uppercase tracking-[0.3em] text-primary">{kicker}</div>
        <h1 className="font-display mt-2 text-4xl md:text-5xl font-semibold tracking-tight">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-md border border-dashed border-border px-6 py-16 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-secondary text-primary">{icon}</div>
      <h3 className="font-display text-2xl">{title}</h3>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBox({ msg, retry }: { msg: string; retry?: () => void }) {
  return (
    <div className="rounded-md border border-destructive/30 bg-destructive/5 p-6 text-sm">
      <div className="font-semibold text-destructive">Couldn't load this.</div>
      <div className="mt-1 text-muted-foreground">{msg}</div>
      {retry && <button onClick={retry} className="mt-3 text-sm font-semibold text-primary underline-offset-4 hover:underline" data-testid="button-retry">Try again</button>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: "primary" | "accent" }) {
  return (
    <div className={cn("rounded-md border border-card-border bg-card p-4", tone === "primary" && "bg-primary text-primary-foreground border-primary", tone === "accent" && "bg-accent/15 border-accent/40")}>
      <div className={cn("text-[10px] uppercase tracking-[0.22em]", tone === "primary" ? "text-primary-foreground/70" : "text-muted-foreground")}>{label}</div>
      <div className="tabular mt-2 text-2xl font-bold">{value}</div>
      {hint && <div className={cn("mt-1 text-xs", tone === "primary" ? "text-primary-foreground/70" : "text-muted-foreground")}>{hint}</div>}
    </div>
  );
}

export function NeedAuth() {
  return (
    <Empty icon={<Lock className="h-6 w-6" />} title="Members only" body="Sign in to step onto this floor. Your paddle, wallet and orders live here." action={<Link href="/auth" className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground" data-testid="link-signin">Sign in</Link>} />
  );
}
