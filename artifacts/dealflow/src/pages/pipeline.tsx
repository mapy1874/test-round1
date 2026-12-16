import { useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Search, MoreHorizontal, Pencil, Trash2, ArrowUp, ArrowDown, ArrowRightLeft, CalendarClock, GripVertical, Columns3 } from 'lucide-react';
import { useGetPipeline, getGetPipelineQueryKey, useMoveDeal, type CrmRecord, type Pipeline, type Stage } from '@workspace/api-client-react';
import { PageHeader, ErrorState, EmptyState, StageDot, Monogram } from '@/components/kit';
import { RecordDialog } from '@/components/record-dialog';
import { ConfirmDelete } from '@/components/confirm-delete';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { money, moneyShort, shortDate, isOverdue, useInvalidateAll } from '@/lib/format';
import { errMsg, errStatus } from '@/lib/session';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type Drop = { stageId: string; index: number } | null;

function positionBetween(list: CrmRecord[], index: number) {
  const prev = list[index - 1];
  const next = list[index];
  if (!prev && !next) return 1024;
  if (!prev) return next.position - 1024;
  if (!next) return prev.position + 1024;
  return (prev.position + next.position) / 2;
}

export default function PipelinePage() {
  const qc = useQueryClient();
  const key = getGetPipelineQueryKey();
  const pipeline = useGetPipeline({ query: { queryKey: key, refetchInterval: 20_000 } });
  const move = useMoveDeal();
  const invalidate = useInvalidateAll();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const [edit, setEdit] = useState<CrmRecord | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CrmRecord | null>(null);
  const [justMoved, setJustMoved] = useState<string | null>(null);
  const dropRef = useRef<Drop>(null);

  const stages = useMemo(() => [...(pipeline.data?.stages ?? [])].sort((a, b) => a.position - b.position), [pipeline.data]);
  const byStage = useMemo(() => {
    const m: Record<string, CrmRecord[]> = {};
    for (const s of stages) m[s.id] = [];
    for (const d of pipeline.data?.deals ?? []) if (d.stageId && m[d.stageId]) m[d.stageId].push(d);
    for (const k in m) m[k].sort((a, b) => a.position - b.position);
    return m;
  }, [pipeline.data, stages]);

  const q = search.trim().toLowerCase();
  const matches = (d: CrmRecord) => !q || [d.title, d.companyName, d.contactName, d.ownerName].some((v) => v?.toLowerCase().includes(q));

  const doMove = (deal: CrmRecord, stageId: string, index: number) => {
    const target = (byStage[stageId] ?? []).filter((d) => d.id !== deal.id);
    const position = positionBetween(target, index);
    if (deal.stageId === stageId && Math.abs(deal.position - position) < 1e-9) return;
    const prev = qc.getQueryData<Pipeline>(key);
    qc.setQueryData<Pipeline>(key, (old) => old ? { ...old, deals: old.deals.map((d) => (d.id === deal.id ? { ...d, stageId, position } : d)) } : old);
    setJustMoved(deal.id);
    setTimeout(() => setJustMoved((j) => (j === deal.id ? null : j)), 700);
    move.mutate(
      { id: deal.id, data: { stageId, position, version: deal.version } },
      {
        onSuccess: (updated) => {
          qc.setQueryData<Pipeline>(key, (old) => old ? { ...old, deals: old.deals.map((d) => (d.id === updated.id ? updated : d)) } : old);
          invalidate();
        },
        onError: (e) => {
          if (prev) qc.setQueryData(key, prev);
          toast({
            title: errStatus(e) === 409 ? 'Someone else moved this deal' : 'Move did not save',
            description: errStatus(e) === 409 ? 'The board has been refreshed with their change. Try the move again if it still applies.' : errMsg(e),
            variant: 'destructive',
          });
          invalidate();
        },
      },
    );
  };

  const setDropBoth = (d: Drop) => { dropRef.current = d; setDrop(d); };
  const onCardOver = (e: DragEvent, stageId: string, idx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const index = e.clientY < r.top + r.height / 2 ? idx : idx + 1;
    if (dropRef.current?.stageId !== stageId || dropRef.current.index !== index) setDropBoth({ stageId, index });
  };
  const onColumnOver = (e: DragEvent, stageId: string, len: number) => {
    e.preventDefault();
    if (dropRef.current?.stageId !== stageId) setDropBoth({ stageId, index: len });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragId;
    const target = dropRef.current;
    const deal = pipeline.data?.deals.find((d) => d.id === id);
    if (deal && target) {
      // translate visual index (which includes the dragged card) into index in list without it
      const col = byStage[target.stageId] ?? [];
      const ownIdx = col.findIndex((d) => d.id === deal.id);
      const index = ownIdx >= 0 && ownIdx < target.index ? target.index - 1 : target.index;
      doMove(deal, target.stageId, index);
    }
    setDragId(null);
    setDropBoth(null);
  };

  const openTotal = stages.filter((s) => s.type === 'open').reduce((a, s) => a + (byStage[s.id] ?? []).reduce((x, d) => x + d.value, 0), 0);
  const openCount = stages.filter((s) => s.type === 'open').reduce((a, s) => a + (byStage[s.id]?.length ?? 0), 0);

  return (
    <div className="flex flex-col">
      <PageHeader eyebrow="Pipeline" title="The board" sub={pipeline.data ? <span className="num">{money(openTotal)} open across {openCount} deal{openCount === 1 ? '' : 's'}</span> : 'Drag a card to move it. Use the card menu to move with a keyboard.'}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter deals" className="h-9 w-48 pl-8 bg-card" data-testid="input-filter-deals" />
        </div>
        <Button size="sm" className="press" onClick={() => setCreating(stages.find((s) => s.type === 'open')?.id ?? '')} disabled={!stages.length} data-testid="button-add-deal"><Plus /> New deal</Button>
      </PageHeader>

      {pipeline.isLoading ? (
        <div className="flex gap-4 overflow-hidden">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="w-[280px] shrink-0 space-y-2"><Skeleton className="h-6 w-32" />{Array.from({ length: 3 - (i % 2) }).map((_, j) => <Skeleton key={j} className="h-24 rounded-md" />)}</div>)}</div>
      ) : pipeline.isError ? (
        <ErrorState message={errMsg(pipeline.error)} onRetry={() => pipeline.refetch()} />
      ) : !stages.length ? (
        <EmptyState icon={<Columns3 />} title="No stages yet" body="An admin can define your pipeline stages in Settings.">
          <Link href="/settings" className="text-sm text-primary underline" data-testid="link-settings-stages">Go to settings</Link>
        </EmptyState>
      ) : (
        <div className="-mx-4 md:-mx-8 overflow-x-auto scroll-thin pb-4">
          <div className="flex gap-3 px-4 md:px-8 min-w-max items-start">
            {stages.map((s) => {
              const deals = byStage[s.id] ?? [];
              const total = deals.reduce((a, d) => a + d.value, 0);
              const isTarget = drop?.stageId === s.id;
              return (
                <section
                  key={s.id}
                  className={cn('w-[280px] shrink-0 rounded-lg border bg-muted/40 transition-colors', isTarget ? 'border-primary/50 bg-primary/[0.04]' : 'border-border')}
                  onDragOver={(e) => onColumnOver(e, s.id, deals.length)}
                  onDrop={onDrop}
                  data-testid={`column-stage-${s.id}`}
                  aria-label={`${s.name} stage`}
                >
                  <header className="sticky top-0 flex items-center gap-2 border-b border-border px-3 py-2.5">
                    <StageDot color={s.color} />
                    <h3 className="flex-1 truncate text-[13px] font-semibold">{s.name}</h3>
                    {s.type !== 'open' && <span className="rounded bg-background px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground num">{s.type}</span>}
                    <span className="num text-[11.5px] text-muted-foreground">{deals.length}</span>
                  </header>
                  <div className="px-3 py-1.5 num text-[11.5px] text-muted-foreground">{moneyShort(total)}</div>
                  <ol className="min-h-[72px] space-y-2 px-2 pb-2">
                    {deals.map((d, idx) => (
                      <li key={d.id} className="relative" onDragOver={(e) => onCardOver(e, s.id, idx)} onDrop={onDrop}>
                        {isTarget && drop?.index === idx && dragId !== d.id && <div className="absolute -top-1.5 left-1 right-1 h-0.5 rounded bg-primary" />}
                        <DealCard
                          deal={d}
                          stages={stages}
                          dimmed={!matches(d)}
                          dragging={dragId === d.id}
                          flash={justMoved === d.id}
                          onDragStart={(e) => { e.dataTransfer.setData('text/plain', d.id); e.dataTransfer.effectAllowed = 'move'; setDragId(d.id); }}
                          onDragEnd={() => { setDragId(null); setDropBoth(null); }}
                          onEdit={() => setEdit(d)}
                          onDelete={() => setDeleting(d)}
                          onMoveStage={(sid) => doMove(d, sid, (byStage[sid] ?? []).filter((x) => x.id !== d.id).length)}
                          onUp={idx > 0 ? () => doMove(d, s.id, idx - 1) : undefined}
                          onDown={idx < deals.length - 1 ? () => doMove(d, s.id, idx + 1) : undefined}
                        />
                      </li>
                    ))}
                    {isTarget && drop?.index === deals.length && <li className="h-0.5 rounded bg-primary mx-1" />}
                    {!deals.length && !isTarget && <li className="rounded-md border border-dashed border-border py-6 text-center text-[12px] text-muted-foreground">Drop deals here</li>}
                  </ol>
                  <button onClick={() => setCreating(s.id)} className="flex w-full items-center gap-1.5 border-t border-border px-3 py-2 text-[12px] text-muted-foreground transition-colors hover:bg-background hover:text-foreground" data-testid={`button-add-deal-${s.id}`}>
                    <Plus className="size-3.5" /> Add deal
                  </button>
                </section>
              );
            })}
          </div>
        </div>
      )}

      <RecordDialog kind="deals" open={!!edit} record={edit} onOpenChange={(o) => !o && setEdit(null)} />
      <RecordDialog kind="deals" open={creating !== null} defaults={{ stageId: creating || undefined }} onOpenChange={(o) => !o && setCreating(null)} />
      <ConfirmDelete kind="deals" record={deleting} onOpenChange={(o) => !o && setDeleting(null)} />
    </div>
  );
}

function DealCard({
  deal, stages, dimmed, dragging, flash, onDragStart, onDragEnd, onEdit, onDelete, onMoveStage, onUp, onDown,
}: {
  deal: CrmRecord; stages: Stage[]; dimmed: boolean; dragging: boolean; flash: boolean;
  onDragStart: (e: DragEvent) => void; onDragEnd: () => void; onEdit: () => void; onDelete: () => void;
  onMoveStage: (id: string) => void; onUp?: () => void; onDown?: () => void;
}) {
  const overdue = isOverdue(deal.expectedCloseDate) && !deal.closedAt;
  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDoubleClick={onEdit}
      className={cn(
        'group relative cursor-grab rounded-md border border-border bg-card p-3 shadow-[0_1px_0_hsl(224_40%_20%/0.04)] lift active:cursor-grabbing',
        dragging && 'opacity-40 rotate-[1.5deg]',
        dimmed && 'opacity-30',
        flash && 'ring-2 ring-primary/40',
      )}
      data-testid={`card-deal-${deal.id}`}
    >
      <div className="flex items-start gap-1.5">
        <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/40 group-hover:text-muted-foreground" />
        <button onClick={onEdit} className="min-w-0 flex-1 text-left" data-testid={`button-edit-deal-${deal.id}`}>
          <div className="line-clamp-2 text-[13.5px] font-medium leading-snug">{deal.title}</div>
          {deal.companyName && <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{deal.companyName}</div>}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="-mr-1 -mt-1 rounded p-1 text-muted-foreground opacity-60 transition hover:bg-muted hover:opacity-100 focus:opacity-100" aria-label="Deal actions" data-testid={`button-deal-menu-${deal.id}`}>
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={onEdit}><Pencil /> Edit deal</DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><ArrowRightLeft className="size-4" /> Move to stage</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {stages.map((s) => (
                  <DropdownMenuItem key={s.id} disabled={s.id === deal.stageId} onClick={() => onMoveStage(s.id)}><StageDot color={s.color} /> {s.name}</DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuItem disabled={!onUp} onClick={onUp}><ArrowUp /> Move up</DropdownMenuItem>
            <DropdownMenuItem disabled={!onDown} onClick={onDown}><ArrowDown /> Move down</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onDelete} className="text-destructive focus:text-destructive"><Trash2 /> Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="num text-[13px] font-medium">{money(deal.value)}</span>
        <span className="flex-1" />
        {deal.expectedCloseDate && (
          <span className={cn('flex items-center gap-1 text-[11px]', overdue ? 'text-destructive' : 'text-muted-foreground')} title={overdue ? 'Past expected close date' : 'Expected close'}>
            <CalendarClock className="size-3" />{shortDate(deal.expectedCloseDate)}
          </span>
        )}
        <Monogram name={deal.ownerName || 'Unassigned'} tone={deal.ownerName ? 'ink' : 'soft'} className="size-5 text-[9px]" />
      </div>
    </article>
  );
}
