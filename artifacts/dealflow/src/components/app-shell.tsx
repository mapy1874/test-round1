import { type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { LayoutGrid, Columns3, Building2, Users, Settings, LogOut, FlaskConical } from 'lucide-react';
import type { Session } from '@workspace/api-client-react';
import { Wordmark, Monogram } from '@/components/kit';
import { useAuthFlow, errMsg } from '@/lib/session';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/', label: 'Overview', icon: LayoutGrid, key: 'overview' },
  { href: '/pipeline', label: 'Pipeline', icon: Columns3, key: 'pipeline' },
  { href: '/companies', label: 'Companies', icon: Building2, key: 'companies' },
  { href: '/contacts', label: 'Contacts', icon: Users, key: 'contacts' },
  { href: '/settings', label: 'Settings', icon: Settings, key: 'settings' },
];

function isActive(loc: string, href: string) {
  return href === '/' ? loc === '/' : loc === href || loc.startsWith(href + '/');
}

export function AppShell({ session, children }: { session: Session; children: ReactNode }) {
  const [loc, setLoc] = useLocation();
  const { run, isPending } = useAuthFlow();
  const { toast } = useToast();
  const logout = async () => {
    try {
      await run('logout');
      setLoc('/login');
    } catch (e) {
      toast({ title: 'Could not sign out', description: errMsg(e), variant: 'destructive' });
    }
  };

  return (
    <div className="min-h-[100dvh] bg-background grain md:pl-[232px]">
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-[232px] flex-col bg-sidebar text-sidebar-foreground ledger-lines">
        <div className="px-5 pt-5 pb-4">
          <Link href="/" className="block" data-testid="link-home"><Wordmark light /></Link>
        </div>
        <div className="mx-3 mb-4 rounded-md border border-sidebar-border bg-sidebar-accent/60 px-3 py-2.5">
          <div className="text-[10px] uppercase tracking-[0.14em] text-sidebar-foreground/50 num">Workspace</div>
          <div className="truncate text-[13px] font-medium text-sidebar-accent-foreground" data-testid="text-workspace-name">{session.workspace?.name}</div>
          {session.demo && (
            <div className="mt-2 flex items-center gap-1.5 rounded bg-primary/15 px-2 py-1 text-[11px] text-[hsl(14_90%_72%)]" data-testid="status-demo">
              <FlaskConical className="size-3" /> Demo workspace, private to you
            </div>
          )}
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((n) => {
            const active = isActive(loc, n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                data-testid={`link-nav-${n.key}`}
                className={cn(
                  'group relative flex items-center gap-3 rounded-md px-3 py-2 text-[13.5px] transition-colors',
                  active ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground',
                )}
              >
                <span className={cn('absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r bg-primary transition-transform duration-200', active ? 'scale-y-100' : 'scale-y-0')} />
                <n.icon className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <div className="flex items-center gap-2.5 rounded-md px-2 py-2">
            <Monogram name={session.user?.name || session.user?.email} tone="vermilion" className="size-8 text-[11px]" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] text-sidebar-accent-foreground" data-testid="text-user-name">{session.user?.name || session.user?.email}</div>
              <div className="text-[11px] capitalize text-sidebar-foreground/55">{session.user?.role}</div>
            </div>
            <button onClick={logout} disabled={isPending} className="rounded p-1.5 text-sidebar-foreground/60 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground press" title="Sign out" data-testid="button-logout">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
        <Wordmark />
        <div className="flex items-center gap-2">
          {session.demo && <span className="rounded bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary" data-testid="status-demo-mobile">Demo</span>}
          <button onClick={logout} className="rounded p-1.5 text-muted-foreground" data-testid="button-logout-mobile"><LogOut className="size-4" /></button>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-8">{children}</main>

      <nav className="md:hidden fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)]">
        {NAV.map((n) => {
          const active = isActive(loc, n.href);
          return (
            <Link key={n.href} href={n.href} data-testid={`link-mnav-${n.key}`} className={cn('flex flex-col items-center gap-1 py-2.5 text-[10.5px]', active ? 'text-[hsl(14_90%_68%)]' : 'text-sidebar-foreground/60')}>
              <n.icon className="size-[18px]" />
              {n.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
