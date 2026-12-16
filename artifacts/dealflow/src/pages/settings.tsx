import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation } from 'wouter';
import { Download, Trash2, Plus, ArrowUp, ArrowDown, UserPlus, Lock, ShieldCheck, Mail } from 'lucide-react';
import {
  useGetTeam, getGetTeamQueryKey, useChangeRole, useRemoveMember, useInviteMember, useRevokeInvite,
  useGetPipeline, getGetPipelineQueryKey, useSaveStages, useDeleteWorkspace, useDeleteAccount, useChangePassword,
  exportWorkspace, type Session, type Stage,
} from '@workspace/api-client-react';
import { PageHeader, ErrorState, Field, Monogram, StageDot } from '@/components/kit';
import { Notice } from '@/components/auth-layout';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { STAGE_SWATCHES, shortDate, useInvalidateAll } from '@/lib/format';
import { errMsg, useScopedReset } from '@/lib/session';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

function Panel({ title, desc, children, danger }: { title: string; desc?: ReactNode; children: ReactNode; danger?: boolean }) {
  return (
    <section className={cn('grid gap-6 border-b border-border py-7 md:grid-cols-[260px_1fr] rise', danger && 'border-destructive/20')}>
      <div>
        <h2 className={cn('font-display text-lg font-semibold', danger && 'text-destructive')}>{title}</h2>
        {desc && <p className="mt-1 text-[13px] text-muted-foreground">{desc}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default function SettingsPage({ session }: { session: Session }) {
  const isAdmin = session.user?.role === 'admin';
  return (
    <>
      <PageHeader eyebrow={session.workspace?.name} title="Settings" sub={isAdmin ? 'You are an admin of this workspace.' : 'Some settings are only available to admins.'} />
      <Tabs defaultValue="team">
        <TabsList className="bg-muted/70">
          <TabsTrigger value="team" data-testid="tab-team">Team</TabsTrigger>
          <TabsTrigger value="stages" data-testid="tab-stages">Stages</TabsTrigger>
          <TabsTrigger value="workspace" data-testid="tab-workspace">Workspace</TabsTrigger>
          <TabsTrigger value="account" data-testid="tab-account">Account</TabsTrigger>
        </TabsList>
        <TabsContent value="team"><TeamTab session={session} /></TabsContent>
        <TabsContent value="stages"><StagesTab isAdmin={isAdmin} /></TabsContent>
        <TabsContent value="workspace"><WorkspaceTab session={session} /></TabsContent>
        <TabsContent value="account"><AccountTab session={session} /></TabsContent>
      </Tabs>
    </>
  );
}

function TeamTab({ session }: { session: Session }) {
  const isAdmin = session.user?.role === 'admin';
  const team = useGetTeam({ query: { queryKey: getGetTeamQueryKey() } });
  const changeRole = useChangeRole();
  const remove = useRemoveMember();
  const invite = useInviteMember();
  const revoke = useRevokeInvite();
  const invalidate = useInvalidateAll();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [inviteMsg, setInviteMsg] = useState<{ tone: 'ok' | 'error'; msg: string } | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);

  const fail = (e: unknown) => toast({ title: 'That did not work', description: errMsg(e), variant: 'destructive' });

  const submitInvite = (e: FormEvent) => {
    e.preventDefault();
    setInviteMsg(null);
    invite.mutate({ data: { email: email.trim(), role } }, {
      onSuccess: (m) => { setInviteMsg({ tone: 'ok', msg: m.message }); setEmail(''); invalidate(); },
      onError: (x) => setInviteMsg({ tone: 'error', msg: errMsg(x) }),
    });
  };

  if (team.isLoading) return <div className="space-y-3 py-7"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>;
  if (team.isError || !team.data) return <div className="py-7"><ErrorState message={errMsg(team.error)} onRetry={() => team.refetch()} /></div>;

  return (
    <>
      <Panel title="Members" desc={`${team.data.members.length} ${team.data.members.length === 1 ? 'person' : 'people'} in this workspace.`}>
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {team.data.members.map((m) => {
            const self = m.id === session.user?.id;
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid={`row-member-${m.id}`}>
                <Monogram name={m.name || m.email} tone={m.role === 'admin' ? 'vermilion' : 'ink'} className="size-8" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium">{m.name || m.email}{self && <span className="ml-2 text-[11px] text-muted-foreground">you</span>}</div>
                  <div className="truncate text-[12px] text-muted-foreground">{m.email}</div>
                </div>
                {isAdmin && !self ? (
                  <>
                    <Select value={m.role} onValueChange={(v) => changeRole.mutate({ id: m.id, data: { role: v as 'admin' | 'member' } }, { onSuccess: () => { invalidate(); toast({ title: 'Role updated', description: `${m.name || m.email} is now ${v}.` }); }, onError: fail })}>
                      <SelectTrigger className="h-8 w-28" data-testid={`select-role-${m.id}`}><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="admin">Admin</SelectItem><SelectItem value="member">Member</SelectItem></SelectContent>
                    </Select>
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setRemoving({ id: m.id, name: m.name || m.email })} data-testid={`button-remove-member-${m.id}`}>Remove</Button>
                  </>
                ) : (
                  <span className="rounded bg-muted px-2 py-0.5 text-[11px] capitalize text-muted-foreground num">{m.role}</span>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>

      {isAdmin && (
        <Panel title="Invite a teammate" desc="Invitations are single-use and expire after seven days. You can revoke a pending one at any time.">
          {!session.emailAvailable && (
            <div className="mb-4"><Notice>Email delivery is not configured on this deployment, so DealFlow cannot email the invitation. Any response from the server below is shown exactly as returned; nothing is sent on your behalf.</Notice></div>
          )}
          {session.demo && <div className="mb-4"><Notice>This is a demo workspace. Invitations created here belong only to this private sample.</Notice></div>}
          <form onSubmit={submitInvite} className="flex flex-col gap-2 sm:flex-row" data-testid="form-invite-member">
            <Input type="email" required placeholder="teammate@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="bg-card sm:flex-1" data-testid="input-invite-email" />
            <Select value={role} onValueChange={(v) => setRole(v as 'admin' | 'member')}>
              <SelectTrigger className="sm:w-32 bg-card" data-testid="select-invite-role"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="member">Member</SelectItem><SelectItem value="admin">Admin</SelectItem></SelectContent>
            </Select>
            <Button type="submit" className="press" disabled={invite.isPending} data-testid="button-send-invite"><UserPlus /> {invite.isPending ? 'Creating...' : 'Invite'}</Button>
          </form>
          {inviteMsg && <div className="mt-3"><Notice tone={inviteMsg.tone}>{inviteMsg.msg}</Notice></div>}

          <div className="mt-6">
            <div className="eyebrow mb-2">Invitations</div>
            {!team.data.invitations.length ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground"><Mail className="mx-auto mb-2 size-4" />No invitations yet.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                {team.data.invitations.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]" data-testid={`row-invite-${i.id}`}>
                    <span className="min-w-0 flex-1 truncate">{i.email}</span>
                    <span className="capitalize text-muted-foreground">{i.role}</span>
                    <span className={cn('rounded px-2 py-0.5 text-[11px] capitalize num', i.status === 'pending' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>{i.status}</span>
                    <span className="w-28 text-right text-[12px] text-muted-foreground">{i.status === 'pending' ? `expires ${shortDate(i.expiresAt)}` : ''}</span>
                    {i.status === 'pending' && (
                      <Button variant="ghost" size="sm" className="h-7 text-destructive" disabled={revoke.isPending} onClick={() => revoke.mutate({ id: i.id }, { onSuccess: () => { invalidate(); toast({ title: 'Invitation revoked' }); }, onError: fail })} data-testid={`button-revoke-${i.id}`}>Revoke</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      )}

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent className="bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>They lose access to this workspace immediately. Deals they own stay in the pipeline.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-remove" onClick={() => removing && remove.mutate({ id: removing.id }, { onSuccess: () => { invalidate(); toast({ title: 'Member removed' }); }, onError: fail })}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function StagesTab({ isAdmin }: { isAdmin: boolean }) {
  const pipeline = useGetPipeline({ query: { queryKey: getGetPipelineQueryKey() } });
  const save = useSaveStages();
  const invalidate = useInvalidateAll();
  const { toast } = useToast();
  const [list, setList] = useState<Stage[]>([]);
  const [err, setErr] = useState('');
  const inited = useRef(false);

  const serverStages = useMemo(() => [...(pipeline.data?.stages ?? [])].sort((a, b) => a.position - b.position), [pipeline.data]);
  useEffect(() => {
    if (!inited.current && serverStages.length) { inited.current = true; setList(serverStages); }
  }, [serverStages]);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const d of pipeline.data?.deals ?? []) if (d.stageId) m[d.stageId] = (m[d.stageId] ?? 0) + 1;
    return m;
  }, [pipeline.data]);

  const dirty = JSON.stringify(list.map((s) => [s.id, s.name, s.color, s.type])) !== JSON.stringify(serverStages.map((s) => [s.id, s.name, s.color, s.type]));
  const upd = (i: number, patch: Partial<Stage>) => setList((l) => l.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const swap = (i: number, j: number) => setList((l) => { const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; });

  if (pipeline.isLoading) return <div className="space-y-2 py-7">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-11" />)}</div>;
  if (pipeline.isError) return <div className="py-7"><ErrorState message={errMsg(pipeline.error)} onRetry={() => pipeline.refetch()} /></div>;

  const submit = () => {
    setErr('');
    if (list.some((s) => !s.name.trim())) return setErr('Every stage needs a name.');
    save.mutate({ data: { stages: list.map((s, i) => ({ ...s, name: s.name.trim(), position: i })) } }, {
      onSuccess: async () => { inited.current = false; await invalidate(); toast({ title: 'Stages saved' }); },
      onError: (e) => setErr(errMsg(e)),
    });
  };

  return (
    <Panel title="Pipeline stages" desc="Order them the way deals actually flow. Won and Lost close a deal; their type is fixed and there is always exactly one of each. A stage can only be deleted when it holds no deals.">
      {!isAdmin && <div className="mb-4"><Notice>Only admins can change stages.</Notice></div>}
      <ul className="space-y-1.5" data-testid="list-stages">
        {list.map((s, i) => {
          const n = counts[s.id] ?? 0;
          const fixed = s.type !== 'open';
          return (
            <li key={s.id || `new-${i}`} className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-2" data-testid={`row-stage-edit-${i}`}>
              <div className="flex flex-col">
                <button disabled={!isAdmin || i === 0} onClick={() => swap(i, i - 1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-25" aria-label="Move stage up" data-testid={`button-stage-up-${i}`}><ArrowUp className="size-3" /></button>
                <button disabled={!isAdmin || i === list.length - 1} onClick={() => swap(i, i + 1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-25" aria-label="Move stage down" data-testid={`button-stage-down-${i}`}><ArrowDown className="size-3" /></button>
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <button disabled={!isAdmin} className="flex size-8 items-center justify-center rounded-md border border-border hover:bg-muted" aria-label="Stage color" data-testid={`button-stage-color-${i}`}><StageDot color={s.color} className="size-3.5" /></button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-2">
                  <div className="grid grid-cols-6 gap-1.5">
                    {STAGE_SWATCHES.map((c) => <button key={c} onClick={() => upd(i, { color: c })} className={cn('size-6 rounded-full transition-transform hover:scale-110', s.color === c && 'ring-2 ring-offset-2 ring-foreground/40')} style={{ background: c }} aria-label={c} />)}
                  </div>
                </PopoverContent>
              </Popover>
              <Input value={s.name} disabled={!isAdmin} onChange={(e) => upd(i, { name: e.target.value })} className="h-8 flex-1 border-transparent bg-transparent shadow-none focus-visible:border-input" maxLength={40} data-testid={`input-stage-name-${i}`} />
              <span className={cn('rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider num', fixed ? 'bg-sidebar text-sidebar-foreground' : 'bg-muted text-muted-foreground')}>{s.type}</span>
              <span className="w-14 text-right num text-[11.5px] text-muted-foreground">{n} deal{n === 1 ? '' : 's'}</span>
              <button
                disabled={!isAdmin || fixed || n > 0}
                title={fixed ? 'Won and Lost stages cannot be deleted' : n > 0 ? 'Move its deals out first' : 'Delete stage'}
                onClick={() => setList((l) => l.filter((_, j) => j !== i))}
                className="rounded p-1.5 text-destructive hover:bg-destructive/10 disabled:text-muted-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                data-testid={`button-stage-delete-${i}`}
              ><Trash2 className="size-3.5" /></button>
            </li>
          );
        })}
      </ul>
      {isAdmin && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => {
            const firstClosed = list.findIndex((s) => s.type !== 'open');
            const ns: Stage = { id: crypto.randomUUID(), name: 'New stage', color: STAGE_SWATCHES[list.length % STAGE_SWATCHES.length], position: 0, type: 'open' };
            setList((l) => { const n = [...l]; n.splice(firstClosed < 0 ? n.length : firstClosed, 0, ns); return n; });
          }} data-testid="button-add-stage"><Plus /> Add stage</Button>
          <span className="flex-1" />
          {dirty && <Button variant="ghost" size="sm" onClick={() => { setList(serverStages); setErr(''); }} data-testid="button-discard-stages">Discard</Button>}
          <Button size="sm" className="press" disabled={!dirty || save.isPending} onClick={submit} data-testid="button-save-stages">{save.isPending ? 'Saving...' : 'Save stages'}</Button>
        </div>
      )}
      {err && <div className="mt-3"><Notice tone="error">{err}</Notice></div>}
    </Panel>
  );
}

function WorkspaceTab({ session }: { session: Session }) {
  const isAdmin = session.user?.role === 'admin';
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const download = async () => {
    setExporting(true);
    try {
      const csv = await exportWorkspace();
      const blob = new Blob([typeof csv === 'string' ? csv : JSON.stringify(csv)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(session.workspace?.name || 'dealflow').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: 'Export ready', description: 'Your CSV has been downloaded.' });
    } catch (e) {
      toast({ title: 'Export failed', description: errMsg(e), variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  };
  return (
    <>
      <Panel title="Workspace" desc="The shared home for your team's records.">
        <div className="rounded-lg border border-border bg-card px-4 py-3">
          <div className="eyebrow">Name</div>
          <div className="mt-1 font-display text-xl" data-testid="text-settings-workspace">{session.workspace?.name}</div>
          {session.demo && <div className="mt-2 text-[12px] text-primary">Demo workspace. Private to this session and seeded with sample data.</div>}
        </div>
      </Panel>
      <Panel title="Export" desc="Download every company, contact and deal as a CSV file.">
        <Button variant="outline" className="press" onClick={download} disabled={exporting} data-testid="button-export-csv"><Download /> {exporting ? 'Preparing...' : 'Download CSV'}</Button>
      </Panel>
      {isAdmin && (
        <Panel danger title="Delete workspace" desc="Permanently removes the workspace and all of its records for everyone.">
          <DangerConfirm kind="workspace" phrase={session.workspace?.name ?? ''} />
        </Panel>
      )}
    </>
  );
}

function DangerConfirm({ kind, phrase }: { kind: 'workspace' | 'account'; phrase: string }) {
  const delWs = useDeleteWorkspace();
  const delAcc = useDeleteAccount();
  const reset = useScopedReset();
  const [, setLoc] = useLocation();
  const [typed, setTyped] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const m = kind === 'workspace' ? delWs : delAcc;
  return (
    <form
      className="max-w-md space-y-3 rounded-lg border border-destructive/25 bg-destructive/[0.03] p-4"
      data-testid={`form-delete-${kind}`}
      onSubmit={(e) => {
        e.preventDefault();
        setErr('');
        m.mutate({ data: { confirmation: typed, password: pw || undefined } }, {
          onSuccess: async () => { await reset(); setLoc(kind === 'workspace' ? '/onboarding' : '/login'); },
          onError: (x) => setErr(errMsg(x)),
        });
      }}
    >
      <Field label={`Type ${kind === 'workspace' ? 'the workspace name' : 'DELETE'} to confirm`} hint={phrase}>
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} className="bg-card" data-testid={`input-confirm-${kind}`} />
      </Field>
      <Field label="Current password" hint="Not required for demo sessions.">
        <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} className="bg-card" data-testid={`input-password-${kind}`} />
      </Field>
      {err && <Notice tone="error">{err}</Notice>}
      <Button type="submit" variant="destructive" disabled={typed !== phrase || m.isPending} className="press" data-testid={`button-delete-${kind}`}>
        <Trash2 /> {m.isPending ? 'Deleting...' : `Delete ${kind} permanently`}
      </Button>
    </form>
  );
}

function AccountTab({ session }: { session: Session }) {
  const change = useChangePassword();
  const resetSession = useScopedReset();
  const [, setLoc] = useLocation();
  const { toast } = useToast();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  return (
    <>
      <Panel title="Profile" desc="How teammates see you.">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <Monogram name={session.user?.name || session.user?.email} tone="vermilion" className="size-10 text-sm" />
          <div>
            <div className="font-medium">{session.user?.name || session.user?.email}</div>
            <div className="text-[12px] text-muted-foreground">{session.user?.email} · <span className="capitalize">{session.user?.role}</span></div>
          </div>
          {session.verified && <span className="ml-auto flex items-center gap-1 text-[12px] text-accent-foreground"><ShieldCheck className="size-3.5" />Verified</span>}
        </div>
      </Panel>
      <Panel title="Password" desc="Use at least 12 characters. Changing it signs you out everywhere.">
        <form
          className="max-w-md space-y-3"
          data-testid="form-change-password"
          onSubmit={(e) => {
            e.preventDefault();
            setErr('');
            if (pw.length < 12) return setErr('Use at least 12 characters.');
            if (pw !== pw2) return setErr('The new passwords do not match.');
            change.mutate({ data: { currentPassword: cur, password: pw } }, {
              onSuccess: async () => { toast({ title: 'Password changed', description: 'Sign in again with your new password.' }); await resetSession(); setLoc('/login'); },
              onError: (x) => setErr(errMsg(x)),
            });
          }}
        >
          <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} className="bg-card" data-testid="input-current-password" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="New password"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="bg-card" data-testid="input-new-password" /></Field>
            <Field label="Repeat new"><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className="bg-card" data-testid="input-new-password-confirm" /></Field>
          </div>
          {err && <Notice tone="error">{err}</Notice>}
          <Button type="submit" variant="outline" className="press" disabled={change.isPending} data-testid="button-change-password"><Lock /> {change.isPending ? 'Updating...' : 'Update password'}</Button>
        </form>
      </Panel>
      <Panel danger title="Delete account" desc="Removes your login and your membership. If you are the last admin, delete or hand over the workspace first.">
        <DangerConfirm kind="account" phrase="DELETE" />
      </Panel>
    </>
  );
}
