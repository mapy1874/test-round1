import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetServerTime,
  getGetServerTimeQueryKey,
  getGetAuctionQueryKey,
  getGetWalletQueryKey,
  getListAuctionsQueryKey,
  getListOrdersQueryKey,
  getListNotificationsQueryKey,
  getGetMarketplaceSummaryQueryKey,
  getListLedgerEntriesQueryKey,
  type AuctionDetail,
} from "@workspace/api-client-react";

export const money = (cents: number | null | undefined) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format((cents ?? 0) / 100);

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";

export const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function errMsg(e: unknown): string {
  const anyE = e as { data?: { error?: string }; message?: string } | null;
  return anyE?.data?.error ?? anyE?.message ?? "Something went wrong";
}

export const CATEGORIES = ["Trading Cards", "Timepieces", "Vinyl", "Sneakers", "Cameras", "Comics"];

/* ---------- server clock ---------- */
type ClockCtx = { offset: number; setServerTime: (iso: string) => void };
const Clock = createContext<ClockCtx>({ offset: 0, setServerTime: () => {} });

export function ClockProvider({ children }: { children: ReactNode }) {
  const [offset, setOffset] = useState(0);
  const { data } = useGetServerTime({ query: { queryKey: getGetServerTimeQueryKey(), refetchInterval: 60_000 } });
  const setServerTime = (iso: string) => {
    const t = new Date(iso).getTime();
    if (!Number.isNaN(t)) setOffset(t - Date.now());
  };
  useEffect(() => {
    if (data?.serverTime) setServerTime(data.serverTime);
  }, [data?.serverTime]);
  return <Clock.Provider value={{ offset, setServerTime }}>{children}</Clock.Provider>;
}
export const useClock = () => useContext(Clock);

export function useNow(interval = 250) {
  const { offset } = useClock();
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), interval);
    setNow(Date.now() + offset);
    return () => clearInterval(t);
  }, [offset, interval]);
  return now;
}

export function splitMs(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60, total: ms };
}
export const pad = (n: number) => String(n).padStart(2, "0");

/* ---------- realtime ---------- */
type WsMsg =
  | { type: "bid_placed"; auctionId: number; currentPriceCents: number; minNextBidCents: number; reserveMet: boolean; endsAt: string; extendedByAntiSniping: boolean; bid: AuctionDetail["bids"][number]; serverTime: string }
  | { type: "auction_settled"; auctionId: number; status: string; winnerMaskedUsername?: string | null }
  | { type: "server_time"; serverTime: string };

export function useRealtime(
  sub: { auctionId?: number; marketplace?: boolean },
  onEvent?: (m: WsMsg) => void,
) {
  const qc = useQueryClient();
  const { setServerTime } = useClock();
  const cb = useRef(onEvent);
  cb.current = onEvent;
  const setRef = useRef(setServerTime);
  setRef.current = setServerTime;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const connect = () => {
      const url = (window.location.protocol === "https:" ? "wss:" : "ws:") + "//" + window.location.host + "/api/ws";
      ws = new WebSocket(url);
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        if (sub.auctionId) ws?.send(JSON.stringify({ type: "subscribe", auctionId: sub.auctionId }));
        if (sub.marketplace) ws?.send(JSON.stringify({ type: "subscribe_marketplace" }));
      };
      ws.onmessage = (ev) => {
        let m: WsMsg;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.type === "server_time") setRef.current(m.serverTime);
        if (m.type === "bid_placed") {
          if (m.serverTime) setRef.current(m.serverTime);
          qc.setQueryData<AuctionDetail>(getGetAuctionQueryKey(m.auctionId), (old) =>
            old ? { ...old, currentPriceCents: m.currentPriceCents, minNextBidCents: m.minNextBidCents, reserveMet: m.reserveMet, endsAt: m.endsAt, bidCount: old.bids.some((b) => b.id === m.bid.id) ? old.bidCount : old.bidCount + 1, extendedCount: old.extendedCount + (m.extendedByAntiSniping ? 1 : 0), bids: old.bids.some((b) => b.id === m.bid.id) ? old.bids : [m.bid, ...old.bids] } : old,
          );
          qc.invalidateQueries({ queryKey: getGetAuctionQueryKey(m.auctionId) });
          qc.invalidateQueries({ queryKey: getGetWalletQueryKey() });
          qc.invalidateQueries({ queryKey: getListAuctionsQueryKey() });
          qc.invalidateQueries({ queryKey: getGetMarketplaceSummaryQueryKey() });
        }
        if (m.type === "auction_settled") {
          qc.invalidateQueries({ queryKey: getGetAuctionQueryKey(m.auctionId) });
          qc.invalidateQueries({ queryKey: getListOrdersQueryKey() });
          qc.invalidateQueries({ queryKey: getGetWalletQueryKey() });
          qc.invalidateQueries({ queryKey: getListLedgerEntriesQueryKey() });
          qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
          qc.invalidateQueries({ queryKey: getListAuctionsQueryKey() });
        }
        cb.current?.(m);
      };
      ws.onclose = () => {
        setConnected(false);
        if (closed) return;
        const delay = Math.min(30000, 1000 * 2 ** attempt) + Math.random() * 400;
        attempt++;
        timer = setTimeout(connect, delay);
      };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [sub.auctionId, sub.marketplace, qc]);

  return connected;
}
