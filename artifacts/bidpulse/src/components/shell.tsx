import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Menu, X, LogOut, Wallet } from "lucide-react";
import {
  useGetCurrentUser,
  getGetCurrentUserQueryKey,
  useLogoutUser,
  useGetWallet,
  getGetWalletQueryKey,
  useListNotifications,
  getListNotificationsQueryKey,
  useHealthCheck,
  getHealthCheckQueryKey,
} from "@workspace/api-client-react";
import { money } from "@/lib/bp";
import { cn } from "@/lib/utils";

export function useMe() {
  const q = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  return { user: q.data?.user ?? null, isLoading: q.isLoading };
}

const NAV = [
  { href: "/", label: "Floor" },
  { href: "/sell", label: "Sell" },
  { href: "/wallet", label: "Wallet" },
  { href: "/orders", label: "Orders" },
  { href: "/account", label: "Account" },
];

export function Shell({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useLocation();
  const qc = useQueryClient();
  const { user } = useMe();
  const [open, setOpen] = useState(false);
  const wallet = useGetWallet({ query: { queryKey: getGetWalletQueryKey(), enabled: !!user } });
  const notes = useListNotifications({ query: { queryKey: getListNotificationsQueryKey(), enabled: !!user, refetchInterval: 30_000 } });
  const health = useHealthCheck({ query: { queryKey: getHealthCheckQueryKey(), refetchInterval: 60_000 } });
  const logout = useLogoutUser();
  const unread = (notes.data ?? []).filter((n) => !n.isRead).length;
  const nav = user?.role === "admin" ? [...NAV, { href: "/admin", label: "Admin" }] : NAV;

  const doLogout = () =>
    logout.mutate(undefined, {
      onSuccess: () => {
        qc.clear();
        setLoc("/auth");
      },
    });

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="sticky top-0 z-40 bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-4 md:px-8">
          <Link href="/" className="flex items-center gap-2.5" data-testid="link-home">
            <span className="grid h-8 w-8 place-items-center rounded-full border border-sidebar-primary text-sidebar-primary">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M2 12h4l2-6 4 12 3-9 2 3h5" /></svg>
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">BidPulse</span>
          </Link>
          <nav className="hidden md:flex items-center gap-1">
            {nav.map((n) => {
              const active = n.href === "/" ? loc === "/" || loc.startsWith("/auctions") : loc.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} data-testid={`link-nav-${n.label.toLowerCase()}`} className={cn("relative px-3 py-2 text-sm transition-colors", active ? "text-sidebar-primary" : "text-sidebar-foreground/70 hover:text-sidebar-foreground")}>
                  {n.label}
                  {active && <span className="absolute inset-x-3 -bottom-[13px] h-[2px] bg-sidebar-primary" />}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden lg:flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-sidebar-foreground/50" data-testid="status-health">
              <span className={cn("h-1.5 w-1.5 rounded-full", health.data?.status === "ok" ? "bg-[hsl(150_60%_50%)]" : "bg-sidebar-foreground/30")} />
              {health.data?.status === "ok" ? "Wire live" : "Connecting"}
            </span>
            {user ? (
              <>
                <Link href="/wallet" className="hidden sm:flex items-center gap-2 rounded-sm border border-sidebar-border px-3 py-1.5 text-xs" data-testid="text-wallet-balance">
                  <Wallet className="h-3.5 w-3.5 text-sidebar-primary" />
                  <span className="tabular">{money(wallet.data?.availableCents)}</span>
                </Link>
                <Link href="/notifications" className="relative p-2" data-testid="link-notifications">
                  <Bell className="h-5 w-5" />
                  {unread > 0 && <span className="tabular absolute -right-0.5 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-sidebar-primary px-1 text-[9px] font-bold text-sidebar-primary-foreground">{unread}</span>}
                </Link>
                <div className="hidden md:flex items-center gap-2">
                  <div className="grid h-8 w-8 place-items-center rounded-full bg-sidebar-accent text-xs font-semibold uppercase" data-testid="text-username">{user.username.slice(0, 2)}</div>
                  <button onClick={doLogout} className="p-2 text-sidebar-foreground/60 hover:text-sidebar-foreground" data-testid="button-logout" aria-label="Sign out"><LogOut className="h-4 w-4" /></button>
                </div>
              </>
            ) : (
              <Link href="/auth" className="rounded-sm bg-sidebar-primary px-4 py-1.5 text-sm font-semibold text-sidebar-primary-foreground" data-testid="link-signin">Take a paddle</Link>
            )}
            <button className="md:hidden p-2" onClick={() => setOpen(!open)} data-testid="button-menu">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
          </div>
        </div>
        {open && (
          <div className="md:hidden border-t border-sidebar-border px-4 py-3 flex flex-col">
            {[...nav, { href: "/notifications", label: "Notifications" }].map((n) => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="py-2.5 text-sm">{n.label}</Link>
            ))}
            {user && <button onClick={doLogout} className="py-2.5 text-left text-sm text-sidebar-primary">Sign out</button>}
          </div>
        )}
      </header>
      <main className="flex-1 mx-auto w-full max-w-[1400px] px-4 py-8 md:px-8 md:py-12">{children}</main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-8 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between md:px-8">
          <span className="font-display text-base text-foreground">BidPulse <span className="text-muted-foreground">— the room never sleeps.</span></span>
          <div className="flex gap-5">
            <Link href="/account#privacy">Privacy</Link>
            <Link href="/account#terms">Terms</Link>
            <Link href="/account#cookies">Cookies</Link>
            <span>18+ only. All amounts USD.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
