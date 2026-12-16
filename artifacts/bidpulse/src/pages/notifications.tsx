import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { BellOff, TrendingDown, Timer, Trophy, BadgeDollarSign, Truck, Banknote, AlertTriangle, Info, Mail } from "lucide-react";
import {
  useListNotifications,
  getListNotificationsQueryKey,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
} from "@workspace/api-client-react";
import { useMe } from "@/components/shell";
import { PageHead, NeedAuth, Empty, ErrorBox } from "@/components/bits";
import { errMsg, fmtDate } from "@/lib/bp";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const ICON = { outbid: TrendingDown, ending_soon: Timer, won: Trophy, sold: BadgeDollarSign, shipped: Truck, paid: Banknote, dispute: AlertTriangle, system: Info };

export default function Notifications() {
  const { user, isLoading } = useMe();
  const qc = useQueryClient();
  const q = useListNotifications({ query: { queryKey: getListNotificationsQueryKey(), enabled: !!user } });
  const one = useMarkNotificationRead();
  const all = useMarkAllNotificationsRead();
  const inval = () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  if (isLoading) return <Skeleton className="h-96" />;
  if (!user) return <NeedAuth />;
  const unread = (q.data ?? []).filter((n) => !n.isRead).length;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead kicker={`${unread} unread`} title="Alerts.">
        <button disabled={!unread || all.isPending} onClick={() => all.mutate(undefined, { onSuccess: inval })} className="rounded-md border border-border px-4 py-2 text-sm disabled:opacity-40" data-testid="button-mark-all-read">Mark all read</button>
      </PageHead>
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorBox msg={errMsg(q.error)} retry={() => q.refetch()} /> : !q.data?.length ? (
        <Empty icon={<BellOff className="h-6 w-6" />} title="Quiet room" body="Outbids, closing bells, wins, sales, shipments and payouts will ring here." />
      ) : (
        <ul className="divide-y divide-border rounded-md border border-card-border bg-card">
          {q.data.map((n) => {
            const Icon = ICON[n.type] ?? Info;
            const href = n.auctionId ? `/auctions/${n.auctionId}` : n.orderId ? "/orders" : null;
            return (
              <li key={n.id} className={cn("flex gap-4 p-4 transition-colors", !n.isRead && "bg-primary/[0.04]")} data-testid={`row-notification-${n.id}`}>
                <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", n.type === "outbid" || n.type === "dispute" ? "bg-destructive/10 text-destructive" : n.type === "won" || n.type === "paid" ? "bg-accent/25 text-foreground" : "bg-secondary text-primary")}><Icon className="h-4 w-4" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={cn("font-medium", !n.isRead && "font-semibold")}>{n.title}</span>
                    {!n.isRead && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                  </div>
                  <p className="text-sm text-muted-foreground">{n.message}</p>
                  <div className="mt-1.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="tabular">{fmtDate(n.createdAt)}</span>
                    {n.emailDispatched && <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> emailed</span>}
                    {href && <Link href={href} className="font-semibold text-primary" data-testid={`link-notification-${n.id}`}>Open</Link>}
                    {!n.isRead && <button onClick={() => one.mutate({ id: n.id }, { onSuccess: inval })} className="font-semibold" data-testid={`button-mark-read-${n.id}`}>Mark read</button>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
