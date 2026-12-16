import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetSessionQueryKey } from '@workspace/api-client-react';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usdCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });

export const money = (n: number | null | undefined) => usd.format(n ?? 0);
export const moneyShort = (n: number | null | undefined) => ((n ?? 0) >= 10000 ? usdCompact.format(n ?? 0) : usd.format(n ?? 0));

export function initials(name?: string | null) {
  if (!name) return '--';
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : (p[0]?.[1] ?? ''))).toUpperCase();
}

export function shortDate(s?: string | null) {
  if (!s) return '';
  const d = new Date(s.length === 10 ? s + 'T00:00:00' : s);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export function relTime(s?: string | null) {
  if (!s) return '';
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return shortDate(s);
}

export function isOverdue(s?: string | null) {
  if (!s) return false;
  const d = new Date(s.length === 10 ? s + 'T23:59:59' : s);
  return d.getTime() < Date.now();
}

/** Invalidates every workspace-scoped query (records, pipeline, dashboard, activity, team). */
export function useInvalidateAll() {
  const qc = useQueryClient();
  return useCallback(
    () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== getGetSessionQueryKey()[0] }),
    [qc],
  );
}

export const STAGE_SWATCHES = ['#c2412d', '#d9822b', '#c9a227', '#4f7a5a', '#2f6f73', '#3a5a8c', '#5b4b8a', '#8a4b6f', '#6b6f78', '#1f7a4d', '#9b2c2c'];
