import { useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetSession,
  getGetSessionQueryKey,
  getSession,
  setCsrfToken,
  useAuthAction,
  type Session,
  type AuthInput,
} from '@workspace/api-client-react';

let currentCsrf = '';
export function setCurrentCsrf(token: string) {
  currentCsrf = token;
  setCsrfToken(token || null);
}

type AuthActionName = 'signup' | 'login' | 'logout' | 'verify' | 'forgot' | 'reset' | 'demo' | 'accept-invite' | 'resend';

export function useSession() {
  const q = useGetSession({ query: { queryKey: getGetSessionQueryKey(), staleTime: 30_000, retry: 1 } });
  useEffect(() => {
    if (q.data?.csrfToken) setCurrentCsrf(q.data.csrfToken);
  }, [q.data?.csrfToken]);
  return q;
}

export function useScopedReset() {
  const qc = useQueryClient();
  return useCallback(async () => {
    qc.removeQueries({ predicate: (query) => query.queryKey[0] !== getGetSessionQueryKey()[0] });
    const s = await qc.fetchQuery({ queryKey: getGetSessionQueryKey(), queryFn: () => getSession(), staleTime: 0 });
    if (s?.csrfToken) setCurrentCsrf(s.csrfToken);
    return s as Session;
  }, [qc]);
}

/** Ensures a CSRF token exists, runs the auth action, then resets scoped caches and refreshes session. */
export function useAuthFlow() {
  const qc = useQueryClient();
  const m = useAuthAction();
  const reset = useScopedReset();
  const run = useCallback(
    async (action: AuthActionName, data: AuthInput = {}) => {
      if (!currentCsrf) {
        const s = await qc.fetchQuery({ queryKey: getGetSessionQueryKey(), queryFn: () => getSession() });
        if (s?.csrfToken) setCurrentCsrf(s.csrfToken);
      }
      const res = await m.mutateAsync({ action, data });
      await reset();
      return res;
    },
    [m, qc, reset],
  );
  return { run, isPending: m.isPending };
}

export function errMsg(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const err = e as { status?: number; data?: unknown; message?: string } | null;
  if (!err) return fallback;
  const d = err.data as { message?: string; error?: string } | string | null | undefined;
  if (typeof d === 'string' && d.trim()) return d;
  if (d && typeof d === 'object') {
    if (d.message) return d.message;
    if (d.error) return d.error;
  }
  if (err.status === 409) return 'A teammate changed this record a moment ago. The latest version has been loaded; review and try again.';
  if (err.status === 403) return 'You do not have permission for that action.';
  if (err.status === 429) return 'Too many attempts. Wait a minute and try again.';
  return err.message || fallback;
}

export function errStatus(e: unknown): number | undefined {
  return (e as { status?: number } | null)?.status;
}

export function readHashToken(): string {
  const h = window.location.hash.replace(/^#/, '');
  if (!h) return '';
  const p = new URLSearchParams(h);
  return p.get('token') ?? (h.includes('=') ? '' : decodeURIComponent(h));
}
