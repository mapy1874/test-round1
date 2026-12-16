import { format } from "date-fns";
import type { Order, OrderStatus } from "@workspace/api-client-react";
import { formatMoney } from "@/lib/store";
import { Totals } from "@/pages/cart";

const tone: Record<OrderStatus, string> = {
  pending: "bg-[hsl(38_70%_86%)] text-[hsl(32_70%_25%)]",
  paid: "bg-accent text-accent-foreground",
  shipped: "bg-secondary text-secondary-foreground",
  delivered: "bg-[hsl(150_25%_78%)] text-[hsl(150_40%_18%)]",
  cancelled: "bg-muted text-muted-foreground",
  refunded: "bg-primary/15 text-primary",
};

export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={`inline-block px-2 py-0.5 text-[10px] font-mono uppercase tracking-widest ${tone[status]}`} data-testid={`status-order-${status}`}>{status}</span>;
}

export function OrderDetail({ order: o }: { order: Order }) {
  return (
    <div className="border hairline bg-card">
      <div className="p-5 border-b hairline flex flex-wrap gap-4 justify-between items-center">
        <div><p className="font-mono text-sm">{o.orderNumber}</p><p className="text-xs text-muted-foreground">{format(new Date(o.createdAt), "d MMM yyyy, HH:mm")}</p></div>
        <StatusPill status={o.status} />
      </div>
      <ul className="divide-y hairline">
        {o.items.map((it) => (
          <li key={it.id} className="px-5 py-3 flex justify-between text-sm gap-4">
            <span>{it.productName} <span className="text-muted-foreground">· {it.variantName} × {it.quantity}</span><span className="block font-mono text-[10px] text-muted-foreground">{it.sku}</span></span>
            <span className="tabular-nums">{formatMoney(it.lineTotalCents, o.currency)}</span>
          </li>
        ))}
      </ul>
      <div className="grid md:grid-cols-2 gap-6 p-5 border-t hairline">
        <div className="text-sm">
          <p className="eyebrow mb-2">Ships to</p>
          <p>{o.shippingFullName}<br />{o.shippingLine1}{o.shippingLine2 ? <><br />{o.shippingLine2}</> : null}<br />{o.shippingPostalCode} {o.shippingCity}, {o.shippingCountryCode}</p>
          {o.trackingNumber && <p className="mt-3 text-xs"><span className="text-muted-foreground">Tracking</span> <span className="font-mono">{o.trackingCarrier} {o.trackingNumber}</span></p>}
          {o.refundedCents > 0 && <p className="mt-3 text-xs text-primary">Refunded {formatMoney(o.refundedCents, o.currency)}</p>}
        </div>
        <Totals sub={o.subtotalCents} disc={o.discountCents} ship={o.shippingCents} vat={o.taxCents} total={o.totalCents} currency={o.currency} promo={o.promoCode} />
      </div>
    </div>
  );
}
