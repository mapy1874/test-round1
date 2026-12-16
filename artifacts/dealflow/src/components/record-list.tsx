import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Search, Plus, Pencil, Trash2, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { keepPreviousData } from '@tanstack/react-query';
import { useListRecords, getListRecordsQueryKey, type CrmRecord } from '@workspace/api-client-react';
import { EmptyState, ErrorState } from '@/components/kit';
import { RecordDialog, type Kind } from '@/components/record-dialog';
import { ConfirmDelete } from '@/components/confirm-delete';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { errMsg } from '@/lib/session';
import { cn } from '@/lib/utils';

export type Column = { key: string; label: string; className?: string; render: (r: CrmRecord) => ReactNode };

const LIMIT = 20;

export function RecordList({ kind, columns, noun, emptyIcon, emptyBody, header }: { kind: Kind; columns: Column[]; noun: string; emptyIcon: ReactNode; emptyBody: string; header: (actions: ReactNode) => ReactNode }) {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<CrmRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<CrmRecord | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setSearch(input.trim()); setPage(1); }, 250);
    return () => clearTimeout(timer.current);
  }, [input]);

  const params = { search: search || undefined, page, limit: LIMIT };
  const list = useListRecords(kind, params, { query: { queryKey: getListRecordsQueryKey(kind, params), placeholderData: keepPreviousData } });
  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  useEffect(() => { if (data && page > pages) setPage(pages); }, [data, page, pages]);

  const actions = (
    <>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Search ${noun}s`} className="h-9 w-56 bg-card pl-8 pr-8" data-testid="input-search" />
        {input && <button onClick={() => setInput('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Clear search" data-testid="button-clear-search"><X className="size-3.5" /></button>}
      </div>
      <Button size="sm" className="press" onClick={() => setCreating(true)} data-testid={`button-add-${noun}`}><Plus /> Add {noun}</Button>
    </>
  );

  let body: ReactNode;
  if (list.isLoading) {
    body = <div className="rounded-lg border border-border bg-card">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="flex gap-6 border-b border-border px-5 py-3.5 last:border-0"><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-24" /></div>)}</div>;
  } else if (list.isError) {
    body = <ErrorState message={errMsg(list.error)} onRetry={() => list.refetch()} />;
  } else if (!data?.items.length) {
    body = search ? (
      <EmptyState icon={<Search />} title={`No ${noun}s match "${search}"`} body="Check the spelling, or search by a different detail.">
        <Button variant="outline" size="sm" onClick={() => setInput('')} data-testid="button-reset-search">Clear search</Button>
      </EmptyState>
    ) : (
      <EmptyState icon={emptyIcon} title={`No ${noun}s yet`} body={emptyBody}>
        <Button className="press" onClick={() => setCreating(true)} data-testid={`button-empty-add-${noun}`}><Plus /> Add the first {noun}</Button>
      </EmptyState>
    );
  } else {
    body = (
      <div className={cn('overflow-hidden rounded-lg border border-border bg-card transition-opacity', list.isFetching && list.isPlaceholderData && 'opacity-60')}>
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left">
                {columns.map((c) => <th key={c.key} className={cn('px-4 py-2.5 font-medium eyebrow', c.className)}>{c.label}</th>)}
                <th className="w-20" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((r, i) => (
                <tr key={r.id} className="group border-b border-border/70 last:border-0 transition-colors hover:bg-primary/[0.03] rise" style={{ animationDelay: `${i * 0.015}s` }} data-testid={`row-${noun}-${r.id}`}>
                  {columns.map((c) => <td key={c.key} className={cn('px-4 py-3 align-middle', c.className)}>{c.render(r)}</td>)}
                  <td className="px-2 text-right">
                    <div className="flex justify-end gap-0.5 opacity-40 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <button onClick={() => setEditing(r)} className="rounded p-1.5 hover:bg-muted" aria-label="Edit" data-testid={`button-edit-${noun}-${r.id}`}><Pencil className="size-3.5" /></button>
                      <button onClick={() => setDeleting(r)} className="rounded p-1.5 text-destructive hover:bg-destructive/10" aria-label="Delete" data-testid={`button-delete-${noun}-${r.id}`}><Trash2 className="size-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">
          <span className="num" data-testid="text-pagination">{(page - 1) * LIMIT + 1}-{Math.min(page * LIMIT, data.total)} of {data.total}</span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="h-7 px-2" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} data-testid="button-prev-page"><ChevronLeft /></Button>
            <span className="num px-1">{page} / {pages}</span>
            <Button variant="ghost" size="sm" className="h-7 px-2" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} data-testid="button-next-page"><ChevronRight /></Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {header(actions)}
      {body}
      <RecordDialog kind={kind} open={creating} onOpenChange={setCreating} />
      <RecordDialog kind={kind} open={!!editing} record={editing} onOpenChange={(o) => !o && setEditing(null)} />
      <ConfirmDelete kind={kind} record={deleting} onOpenChange={(o) => !o && setDeleting(null)} />
    </>
  );
}
