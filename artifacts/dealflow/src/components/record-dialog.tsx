import { useEffect, useState, type FormEvent } from 'react';
import {
  useCreateRecord,
  useUpdateRecord,
  useListRecords,
  useGetPipeline,
  useGetTeam,
  getListRecordsQueryKey,
  getGetPipelineQueryKey,
  getGetTeamQueryKey,
  type CrmRecord,
  type RecordInput,
} from '@workspace/api-client-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field, StageDot } from '@/components/kit';
import { errMsg, errStatus } from '@/lib/session';
import { useInvalidateAll } from '@/lib/format';
import { useToast } from '@/hooks/use-toast';

export type Kind = 'companies' | 'contacts' | 'deals';
const NONE = '__none';
const LABEL: Record<Kind, string> = { companies: 'company', contacts: 'contact', deals: 'deal' };

type Props = {
  kind: Kind;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  record?: CrmRecord | null;
  defaults?: Partial<RecordInput>;
  onSaved?: (r: CrmRecord) => void;
};

type FormState = Record<string, string>;

function initial(kind: Kind, record?: CrmRecord | null, defaults?: Partial<RecordInput>): FormState {
  const r = record;
  const d = defaults ?? {};
  return {
    name: r?.name ?? d.name ?? '',
    website: r?.website ?? '',
    industry: r?.industry ?? '',
    notes: r?.notes ?? '',
    email: r?.email ?? '',
    phone: r?.phone ?? '',
    jobTitle: r?.jobTitle ?? '',
    companyId: r?.companyId ?? d.companyId ?? NONE,
    contactId: r?.contactId ?? d.contactId ?? NONE,
    title: r?.title ?? d.title ?? '',
    value: r ? String(r.value ?? 0) : d.value != null ? String(d.value) : '',
    stageId: r?.stageId ?? d.stageId ?? '',
    ownerId: r?.ownerId ?? d.ownerId ?? NONE,
    expectedCloseDate: (r?.expectedCloseDate ?? '').slice(0, 10),
    kind,
  };
}

export function RecordDialog({ kind, open, onOpenChange, record, defaults, onSaved }: Props) {
  const [f, setF] = useState<FormState>(() => initial(kind, record, defaults));
  const [error, setError] = useState('');
  const create = useCreateRecord();
  const update = useUpdateRecord();
  const invalidate = useInvalidateAll();
  const { toast } = useToast();
  const isEdit = !!record;

  const needCompanies = open && kind !== 'companies';
  const companies = useListRecords('companies', { limit: 100 }, { query: { enabled: needCompanies, queryKey: getListRecordsQueryKey('companies', { limit: 100 }) } });
  const contacts = useListRecords('contacts', { limit: 100 }, { query: { enabled: open && kind === 'deals', queryKey: getListRecordsQueryKey('contacts', { limit: 100 }) } });
  const pipeline = useGetPipeline({ query: { enabled: open && kind === 'deals', queryKey: getGetPipelineQueryKey() } });
  const team = useGetTeam({ query: { enabled: open && kind === 'deals', queryKey: getGetTeamQueryKey() } });

  useEffect(() => {
    if (open) {
      setF(initial(kind, record, defaults));
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record?.id, record?.version]);

  useEffect(() => {
    if (open && kind === 'deals' && !f.stageId && pipeline.data?.stages?.length) {
      const first = [...pipeline.data.stages].sort((a, b) => a.position - b.position).find((s) => s.type === 'open') ?? pipeline.data.stages[0];
      setF((p) => ({ ...p, stageId: first.id }));
    }
  }, [open, kind, f.stageId, pipeline.data]);

  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const nul = (v: string) => (v === NONE || v === '' ? null : v);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    let data: RecordInput;
    if (kind === 'companies') {
      if (!f.name.trim()) return setError('A company needs a name.');
      data = { name: f.name.trim(), website: f.website.trim(), industry: f.industry.trim(), notes: f.notes };
    } else if (kind === 'contacts') {
      if (!f.name.trim()) return setError('A contact needs a name.');
      data = { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), jobTitle: f.jobTitle.trim(), companyId: nul(f.companyId), notes: f.notes };
    } else {
      if (!f.title.trim()) return setError('A deal needs a title.');
      const value = f.value === '' ? 0 : Number(f.value);
      if (!Number.isFinite(value) || value < 0) return setError('Value must be a positive number.');
      data = {
        title: f.title.trim(),
        value,
        stageId: f.stageId || undefined,
        companyId: nul(f.companyId),
        contactId: nul(f.contactId),
        ownerId: nul(f.ownerId),
        expectedCloseDate: f.expectedCloseDate || null,
      };
    }
    const onSuccess = (r: CrmRecord) => {
      invalidate();
      toast({ title: isEdit ? `Saved ${LABEL[kind]}` : `Added ${LABEL[kind]}`, description: r.title || r.name });
      onSaved?.(r);
      onOpenChange(false);
    };
    const onError = (err: unknown) => {
      setError(errMsg(err));
      if (errStatus(err) === 409) invalidate();
    };
    if (record) update.mutate({ kind, id: record.id, data: { ...data, version: record.version } }, { onSuccess, onError });
    else create.mutate({ kind, data }, { onSuccess, onError });
  };

  const pending = create.isPending || update.isPending;
  const stages = [...(pipeline.data?.stages ?? [])].sort((a, b) => a.position - b.position);
  const contactOptions = (contacts.data?.items ?? []).filter((c) => f.companyId === NONE || !c.companyId || c.companyId === f.companyId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px] bg-card">
        <DialogHeader>
          <div className="eyebrow">{isEdit ? 'Edit' : 'New'} {LABEL[kind]}</div>
          <DialogTitle className="font-display text-2xl">
            {isEdit ? record?.title || record?.name : kind === 'deals' ? 'Open a deal' : kind === 'contacts' ? 'Add a person' : 'Add a company'}
          </DialogTitle>
          <DialogDescription className="sr-only">Fill in the {LABEL[kind]} details.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3.5" data-testid={`form-${kind}`}>
          {kind === 'deals' && (
            <>
              <Field label="Deal title" htmlFor="f-title">
                <Input id="f-title" autoFocus value={f.title} onChange={(e) => set('title')(e.target.value)} placeholder="e.g. Annual renewal, 40 seats" data-testid="input-title" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Value (USD)" htmlFor="f-value">
                  <Input id="f-value" inputMode="decimal" className="num" value={f.value} onChange={(e) => set('value')(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" data-testid="input-value" />
                </Field>
                <Field label="Expected close" htmlFor="f-close">
                  <Input id="f-close" type="date" value={f.expectedCloseDate} onChange={(e) => set('expectedCloseDate')(e.target.value)} data-testid="input-close-date" />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Stage">
                  <Select value={f.stageId || undefined} onValueChange={set('stageId')}>
                    <SelectTrigger data-testid="select-stage"><SelectValue placeholder="Choose stage" /></SelectTrigger>
                    <SelectContent>
                      {stages.map((s) => (
                        <SelectItem key={s.id} value={s.id}><span className="flex items-center gap-2"><StageDot color={s.color} />{s.name}</span></SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Owner">
                  <Select value={f.ownerId} onValueChange={set('ownerId')}>
                    <SelectTrigger data-testid="select-owner"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Unassigned</SelectItem>
                      {(team.data?.members ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{m.name || m.email}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </>
          )}
          {kind !== 'deals' && (
            <Field label={kind === 'companies' ? 'Company name' : 'Full name'} htmlFor="f-name">
              <Input id="f-name" autoFocus value={f.name} onChange={(e) => set('name')(e.target.value)} data-testid="input-name" />
            </Field>
          )}
          {kind === 'companies' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Website" htmlFor="f-web"><Input id="f-web" value={f.website} onChange={(e) => set('website')(e.target.value)} placeholder="example.com" data-testid="input-website" /></Field>
              <Field label="Industry" htmlFor="f-ind"><Input id="f-ind" value={f.industry} onChange={(e) => set('industry')(e.target.value)} placeholder="Logistics" data-testid="input-industry" /></Field>
            </div>
          )}
          {kind === 'contacts' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Email" htmlFor="f-email"><Input id="f-email" type="email" value={f.email} onChange={(e) => set('email')(e.target.value)} data-testid="input-email" /></Field>
                <Field label="Phone" htmlFor="f-phone"><Input id="f-phone" value={f.phone} onChange={(e) => set('phone')(e.target.value)} data-testid="input-phone" /></Field>
              </div>
              <Field label="Job title" htmlFor="f-job"><Input id="f-job" value={f.jobTitle} onChange={(e) => set('jobTitle')(e.target.value)} data-testid="input-job-title" /></Field>
            </>
          )}
          {kind !== 'companies' && (
            <div className={kind === 'deals' ? 'grid grid-cols-2 gap-3' : ''}>
              <Field label="Company">
                <Select value={f.companyId} onValueChange={set('companyId')}>
                  <SelectTrigger data-testid="select-company"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No company</SelectItem>
                    {f.companyId !== NONE && !(companies.data?.items ?? []).some((c) => c.id === f.companyId) && (
                      <SelectItem value={f.companyId}>{record?.companyName ?? 'Current company'}</SelectItem>
                    )}
                    {(companies.data?.items ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              {kind === 'deals' && (
                <Field label="Primary contact">
                  <Select value={f.contactId} onValueChange={set('contactId')}>
                    <SelectTrigger data-testid="select-contact"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No contact</SelectItem>
                      {f.contactId !== NONE && !contactOptions.some((c) => c.id === f.contactId) && (
                        <SelectItem value={f.contactId}>{record?.contactName ?? 'Current contact'}</SelectItem>
                      )}
                      {contactOptions.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
          )}
          {kind !== 'deals' && <Field label="Notes" htmlFor="f-notes">
            <Textarea id="f-notes" rows={3} value={f.notes} onChange={(e) => set('notes')(e.target.value)} placeholder="What matters about this relationship?" data-testid="input-notes" />
          </Field>}
          {error && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive" data-testid="text-form-error">{error}</p>}
          <DialogFooter className="pt-1">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} data-testid="button-cancel">Cancel</Button>
            <Button type="submit" disabled={pending} className="press min-w-28" data-testid="button-save">
              {pending ? 'Saving...' : isEdit ? 'Save changes' : `Add ${LABEL[kind]}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
