import { useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { ArrowLeft, Globe, Pencil, Trash2, Plus, Users, Columns3, Building2 } from 'lucide-react';
import {
  useGetRecord, getGetRecordQueryKey, useListRecords, getListRecordsQueryKey, useGetPipeline, getGetPipelineQueryKey, type CrmRecord,
} from '@workspace/api-client-react';
import { EmptyState, ErrorState, Monogram, StageDot } from '@/components/kit';
import { RecordDialog, type Kind } from '@/components/record-dialog';
import { ConfirmDelete } from '@/components/confirm-delete';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { money, shortDate, relTime } from '@/lib/format';
import { errMsg, errStatus } from '@/lib/session';

export default function CompanyDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [, setLoc] = useLocation();
  const company = useGetRecord('companies', id, { query: { enabled: !!id, queryKey: getGetRecordQueryKey('companies', id) } });
  const p = { companyId: id, limit: 100 };
  const contacts = useListRecords('contacts', p, { query: { enabled: !!id, queryKey: getListRecordsQueryKey('contacts', p) } });
  const deals = useListRecords('deals', p, { query: { enabled: !!id, queryKey: getListRecordsQueryKey('deals', p) } });
  const pipeline = useGetPipeline({ query: { queryKey: getGetPipelineQueryKey() } });
  const [editCompany, setEditCompany] = useState(false);
  const [delCompany, setDelCompany] = useState<CrmRecord | null>(null);
  const [create, setCreate] = useState<Kind | null>(null);
  const [edit, setEdit] = useState<{ kind: Kind; r: CrmRecord } | null>(null);
  const [del, setDel] = useState<{ kind: Kind; r: CrmRecord } | null>(null);

  const back = <Link href="/companies" className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground" data-testid="link-back"><ArrowLeft className="size-4" /> Companies</Link>;

  if (company.isLoading) return <>{back}<Skeleton className="h-10 w-72" /><Skeleton className="mt-3 h-4 w-48" /><div className="mt-8 grid gap-6 lg:grid-cols-2"><Skeleton className="h-60" /><Skeleton className="h-60" /></div></>;
  if (company.isError || !company.data) {
    return (
      <>{back}
        {errStatus(company.error) === 404 ? (
          <EmptyState icon={<Building2 />} title="This company is not here" body="It may have been deleted by a teammate, or the link is wrong.">
            <Button variant="outline" onClick={() => setLoc('/companies')} data-testid="button-back-companies">Back to companies</Button>
          </EmptyState>
        ) : <ErrorState message={errMsg(company.error)} onRetry={() => company.refetch()} />}
      </>
    );
  }

  const c = company.data;
  const stageMap = new Map((pipeline.data?.stages ?? []).map((s) => [s.id, s]));
  const dealItems = deals.data?.items ?? [];
  const openValue = dealItems.filter((d) => stageMap.get(d.stageId ?? '')?.type === 'open').reduce((a, d) => a + d.value, 0);
  const wonValue = dealItems.filter((d) => stageMap.get(d.stageId ?? '')?.type === 'won').reduce((a, d) => a + d.value, 0);

  return (
    <>
      {back}
      <div className="flex flex-col gap-5 border-b border-border pb-6 md:flex-row md:items-end rise">
        <Monogram name={c.name} tone="vermilion" className="size-14 rounded-lg text-lg" />
        <div className="min-w-0 flex-1">
          <div className="eyebrow">{c.industry || 'Company'}</div>
          <h1 className="font-display text-[34px] font-semibold leading-tight" data-testid="text-company-name">{c.name}</h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
            {c.website && <a href={/^https?:\/\//.test(c.website) ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 hover:text-primary"><Globe className="size-3.5" />{c.website.replace(/^https?:\/\//, '')}</a>}
            <span>Updated {relTime(c.updatedAt)}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="press" onClick={() => setEditCompany(true)} data-testid="button-edit-company"><Pencil /> Edit</Button>
          <Button variant="outline" size="sm" className="press text-destructive" onClick={() => setDelCompany(c)} data-testid="button-delete-company"><Trash2 /> Delete</Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border my-6">
        {[['Open value', money(openValue)], ['Won value', money(wonValue)], ['People', String(contacts.data?.total ?? 0)]].map(([l, v]) => (
          <div key={l} className="bg-card px-5 py-4"><div className="eyebrow">{l}</div><div className="mt-1.5 num text-xl">{v}</div></div>
        ))}
      </div>

      {c.notes && <div className="mb-6 rounded-lg border border-border bg-card px-5 py-4 text-[14px] leading-relaxed whitespace-pre-wrap"><div className="eyebrow mb-2">Notes</div>{c.notes}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card">
          <header className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="font-display text-lg font-semibold">Deals <span className="num text-sm text-muted-foreground">{dealItems.length}</span></h2>
            <Button size="sm" variant="ghost" onClick={() => setCreate('deals')} data-testid="button-add-company-deal"><Plus /> Deal</Button>
          </header>
          {deals.isLoading ? <div className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            : deals.isError ? <div className="p-4"><ErrorState message={errMsg(deals.error)} onRetry={() => deals.refetch()} /></div>
            : !dealItems.length ? <div className="px-5 py-10 text-center text-sm text-muted-foreground"><Columns3 className="mx-auto mb-2 size-5 text-primary" />No deals with {c.name} yet.</div>
            : (
              <ul className="divide-y divide-border">
                {dealItems.map((d) => {
                  const s = stageMap.get(d.stageId ?? '');
                  return (
                    <li key={d.id} className="group flex items-center gap-3 px-5 py-3" data-testid={`row-company-deal-${d.id}`}>
                      <div className="min-w-0 flex-1">
                        <button onClick={() => setEdit({ kind: 'deals', r: d })} className="truncate text-left text-[13.5px] font-medium hover:text-primary">{d.title}</button>
                        <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><StageDot color={s?.color} />{s?.name ?? 'No stage'}{d.expectedCloseDate ? ` · ${shortDate(d.expectedCloseDate)}` : ''}</div>
                      </div>
                      <span className="num text-[13px]">{money(d.value)}</span>
                      <button onClick={() => setDel({ kind: 'deals', r: d })} className="rounded p-1.5 text-destructive opacity-0 group-hover:opacity-100 hover:bg-destructive/10" aria-label="Delete deal" data-testid={`button-delete-deal-${d.id}`}><Trash2 className="size-3.5" /></button>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
        <section className="rounded-lg border border-border bg-card">
          <header className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="font-display text-lg font-semibold">People <span className="num text-sm text-muted-foreground">{contacts.data?.items.length ?? 0}</span></h2>
            <Button size="sm" variant="ghost" onClick={() => setCreate('contacts')} data-testid="button-add-company-contact"><Plus /> Person</Button>
          </header>
          {contacts.isLoading ? <div className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            : contacts.isError ? <div className="p-4"><ErrorState message={errMsg(contacts.error)} onRetry={() => contacts.refetch()} /></div>
            : !contacts.data?.items.length ? <div className="px-5 py-10 text-center text-sm text-muted-foreground"><Users className="mx-auto mb-2 size-5 text-primary" />No people linked to {c.name} yet.</div>
            : (
              <ul className="divide-y divide-border">
                {contacts.data.items.map((p) => (
                  <li key={p.id} className="group flex items-center gap-3 px-5 py-3" data-testid={`row-company-contact-${p.id}`}>
                    <Monogram name={p.name} className="size-8" />
                    <div className="min-w-0 flex-1">
                      <button onClick={() => setEdit({ kind: 'contacts', r: p })} className="text-[13.5px] font-medium hover:text-primary">{p.name}</button>
                      <div className="truncate text-[12px] text-muted-foreground">{[p.jobTitle, p.email, p.phone].filter(Boolean).join(' · ') || 'No details yet'}</div>
                    </div>
                    <button onClick={() => setDel({ kind: 'contacts', r: p })} className="rounded p-1.5 text-destructive opacity-0 group-hover:opacity-100 hover:bg-destructive/10" aria-label="Delete contact" data-testid={`button-delete-contact-${p.id}`}><Trash2 className="size-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>

      <RecordDialog kind="companies" open={editCompany} record={c} onOpenChange={setEditCompany} />
      <ConfirmDelete kind="companies" record={delCompany} onOpenChange={(o) => !o && setDelCompany(null)} onDeleted={() => setLoc('/companies')} />
      {create && <RecordDialog kind={create} open={!!create} defaults={{ companyId: c.id }} onOpenChange={(o) => !o && setCreate(null)} />}
      {edit && <RecordDialog kind={edit.kind} open={!!edit} record={edit.r} onOpenChange={(o) => !o && setEdit(null)} />}
      <ConfirmDelete kind={del?.kind ?? 'deals'} record={del?.r ?? null} onOpenChange={(o) => !o && setDel(null)} />
    </>
  );
}
