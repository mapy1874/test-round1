import { useState } from 'react';
import { Link } from 'wouter';
import { Plus, Building2, Columns3, ArrowUpRight, History, Users } from 'lucide-react';
import { useGetDashboard, getGetDashboardQueryKey, useGetActivity, getGetActivityQueryKey, type Session } from '@workspace/api-client-react';
import { PageHeader, EmptyState, ErrorState, StageDot, Monogram } from '@/components/kit';
import { RecordDialog, type Kind } from '@/components/record-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { money, moneyShort, relTime, shortDate } from '@/lib/format';
import { errMsg } from '@/lib/session';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function DashboardPage({ session }: { session: Session }) {
  const dash = useGetDashboard({ query: { queryKey: getGetDashboardQueryKey(), refetchInterval: 20_000 } });
  const activity = useGetActivity({ query: { queryKey: getGetActivityQueryKey(), refetchInterval: 20_000 } });
  const [dialog, setDialog] = useState<Kind | null>(null);
  const d = dash.data;
  const first = (session.user?.name || '').split(' ')[0];
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  const header = (
    <PageHeader eyebrow={today} title={<>{greeting()}{first ? `, ${first}` : ''}.</>} sub="Where the money is, and what moved.">
      <Button variant="outline" size="sm" className="press" onClick={() => setDialog('companies')} data-testid="button-add-company"><Building2 /> Company</Button>
      <Button size="sm" className="press" onClick={() => setDialog('deals')} data-testid="button-add-deal"><Plus /> New deal</Button>
    </PageHeader>
  );

  const dialogs = dialog && <RecordDialog kind={dialog} open={!!dialog} onOpenChange={(o) => !o && setDialog(null)} />;

  if (dash.isLoading) {
    return (
      <>{header}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-lg border border-border bg-border">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="bg-card p-5"><Skeleton className="h-3 w-20" /><Skeleton className="mt-3 h-8 w-32" /><Skeleton className="mt-2 h-3 w-16" /></div>)}</div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]"><Skeleton className="h-72 rounded-lg" /><Skeleton className="h-72 rounded-lg" /></div>
      </>
    );
  }
  if (dash.isError || !d) return <>{header}<ErrorState message={errMsg(dash.error)} onRetry={() => dash.refetch()} /></>;

  const isEmpty = d.openDeals === 0 && d.totalCompanies === 0 && d.totalContacts === 0 && d.recentDeals.length === 0;
  const winRate = d.winRate;
  const openStages = d.stages.filter((s) => s.type === 'open');
  const maxValue = Math.max(1, ...d.stages.map((s) => s.value));
  const openTotal = openStages.reduce((a, s) => a + s.value, 0);

  if (isEmpty) {
    return (
      <>{header}{dialogs}
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <EmptyState icon={<Columns3 />} title="A clean ledger" body="This workspace has no companies, people or deals yet. Start with the account you are closest to winning; everything else builds from there." className="lg:py-20">
            <Button className="press" onClick={() => setDialog('deals')} data-testid="button-empty-add-deal"><Plus /> Open your first deal</Button>
            <Button variant="outline" className="press" onClick={() => setDialog('companies')} data-testid="button-empty-add-company">Add a company</Button>
          </EmptyState>
          <div className="rounded-lg border border-border bg-card p-6 rise" style={{ animationDelay: '.1s' }}>
            <div className="eyebrow mb-4">First steps</div>
            <ol className="space-y-4">
              {[
                ['Add the companies you sell to', '/companies'],
                ['Add the people you talk to there', '/contacts'],
                ['Put open opportunities on the pipeline', '/pipeline'],
                ['Invite teammates and shape your stages', '/settings'],
              ].map(([t, href], i) => (
                <li key={href}>
                  <Link href={href} className="group flex items-center gap-3 text-sm" data-testid={`link-step-${i}`}>
                    <span className="flex size-6 items-center justify-center rounded-full border border-border num text-[11px] text-muted-foreground group-hover:border-primary group-hover:text-primary transition-colors">{i + 1}</span>
                    <span className="flex-1">{t}</span>
                    <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </>
    );
  }

  const kpis = [
    { label: 'Open pipeline', value: money(d.openValue), meta: `${d.openDeals} open deal${d.openDeals === 1 ? '' : 's'}`, accent: true, id: 'open-value' },
    { label: 'Won this month', value: money(d.wonValueThisMonth), meta: `${d.wonThisMonth} closed won`, id: 'won-value' },
    { label: 'Lost this month', value: money(d.lostValueThisMonth), meta: `${d.lostThisMonth} closed lost`, id: 'lost-value' },
    { label: 'Win rate', value: `${winRate.toFixed(1)}%`, meta: 'won / (won + lost)', id: 'win-rate' },
  ];

  return (
    <>
      {header}{dialogs}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-lg border border-border bg-border">
        {kpis.map((k, i) => (
          <div key={k.label} className="relative bg-card p-5 rise" style={{ animationDelay: `${i * 0.05}s` }}>
            {k.accent && <span className="absolute left-0 top-5 h-8 w-[3px] rounded-r bg-primary" />}
            <div className="eyebrow">{k.label}</div>
            <div className="mt-2 num text-[22px] md:text-[28px] font-medium leading-none text-foreground" data-testid={`text-${k.id}`}>{k.value}</div>
            <div className="mt-2 text-[12px] text-muted-foreground">{k.meta}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-lg border border-border bg-card rise" style={{ animationDelay: '.15s' }}>
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="font-display text-lg font-semibold">Value by stage</h2>
            <Link href="/pipeline" className="text-[12px] text-muted-foreground hover:text-primary flex items-center gap-1" data-testid="link-open-pipeline">Open board <ArrowUpRight className="size-3.5" /></Link>
          </div>
          {openTotal > 0 && (
            <div className="px-5 pt-5">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                {openStages.map((s, i) => s.value > 0 && (
                  <div key={s.id} className="h-full grow" title={`${s.name}: ${money(s.value)}`} style={{ width: `${(s.value / openTotal) * 100}%`, background: s.color, animationDelay: `${0.2 + i * 0.06}s` }} />
                ))}
              </div>
              <div className="mt-1.5 text-[11px] text-muted-foreground">Share of open value across open stages</div>
            </div>
          )}
          <ul className="divide-y divide-border px-5 py-2">
            {d.stages.map((s, i) => (
              <li key={s.id} className="grid grid-cols-[minmax(0,140px)_1fr_auto] items-center gap-4 py-2.5" data-testid={`row-stage-${s.id}`}>
                <span className="flex items-center gap-2 truncate text-[13px]"><StageDot color={s.color} />{s.name}</span>
                <div className="h-1.5 rounded-full bg-muted">
                  <div className="h-1.5 rounded-full grow" style={{ width: `${(s.value / maxValue) * 100}%`, background: s.color, opacity: s.type === 'lost' ? 0.5 : 1, animationDelay: `${0.25 + i * 0.05}s` }} />
                </div>
                <span className="text-right num text-[12.5px]"><span className="text-foreground">{moneyShort(s.value)}</span><span className="ml-2 text-muted-foreground">{s.count}</span></span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 border-t border-border">
            <Link href="/companies" className="group flex items-center justify-between px-5 py-3.5 hover:bg-muted/50 transition-colors" data-testid="link-companies-total">
              <span className="flex items-center gap-2 text-[13px] text-muted-foreground"><Building2 className="size-4" />Companies</span>
              <span className="num text-lg">{d.totalCompanies}</span>
            </Link>
            <Link href="/contacts" className="group flex items-center justify-between border-l border-border px-5 py-3.5 hover:bg-muted/50 transition-colors" data-testid="link-contacts-total">
              <span className="flex items-center gap-2 text-[13px] text-muted-foreground"><Users className="size-4" />Contacts</span>
              <span className="num text-lg">{d.totalContacts}</span>
            </Link>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card rise" style={{ animationDelay: '.2s' }}>
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="font-display text-lg font-semibold">Recently touched deals</h2>
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="size-1.5 rounded-full bg-accent-foreground pulse-dot" />live</span>
          </div>
          {d.recentDeals.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">No deals yet. They will appear here as your team works them.</p>
          ) : (
            <ul className="divide-y divide-border">
              {d.recentDeals.slice(0, 8).map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-5 py-3" data-testid={`row-recent-deal-${r.id}`}>
                  <Monogram name={r.ownerName || 'Unassigned'} tone="soft" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium">{r.title}</div>
                    <div className="truncate text-[12px] text-muted-foreground">
                      {r.companyId ? <Link href={`/companies/${r.companyId}`} className="hover:text-primary">{r.companyName}</Link> : 'No company'}
                      {r.expectedCloseDate ? ` · closes ${shortDate(r.expectedCloseDate)}` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num text-[13px]">{money(r.value)}</div>
                    <div className="text-[11px] text-muted-foreground">{relTime(r.updatedAt)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="mt-6 rounded-lg border border-border bg-card rise" style={{ animationDelay: '.25s' }}>
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <History className="size-4 text-muted-foreground" />
          <h2 className="font-display text-lg font-semibold">Workspace activity</h2>
        </div>
        {activity.isLoading ? (
          <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-4 w-3/4" />)}</div>
        ) : activity.isError ? (
          <div className="p-5"><ErrorState message={errMsg(activity.error)} onRetry={() => activity.refetch()} /></div>
        ) : !activity.data?.length ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">Nothing has happened here yet.</p>
        ) : (
          <ul className="grid md:grid-cols-2 gap-x-8 px-5 py-2">
            {activity.data.slice(0, 12).map((a) => (
              <li key={a.id} className="flex items-baseline gap-3 border-b border-border/60 py-2.5 text-[13px]" data-testid={`row-activity-${a.id}`}>
                <span className="w-16 shrink-0 num text-[11px] text-muted-foreground">{relTime(a.createdAt)}</span>
                <span className="text-foreground/85">{a.action}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
