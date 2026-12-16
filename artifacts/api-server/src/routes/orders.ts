import { Router, type IRouter } from "express";
import { eq, or, desc } from "drizzle-orm";
import {
  db,
  ordersTable,
  auctionsTable,
  usersTable,
  notificationsTable,
} from "@workspace/db";
import {
  ListOrdersQueryParams,
  ListOrdersResponse,
  GetOrderParams,
  GetOrderResponse,
  SubmitShippingAddressParams,
  SubmitShippingAddressBody,
  SubmitShippingAddressResponse,
  ShipOrderParams,
  ShipOrderBody,
  ShipOrderResponse,
  ConfirmOrderReceiptParams,
  ConfirmOrderReceiptResponse,
  OpenOrderDisputeParams,
  OpenOrderDisputeBody,
  OpenOrderDisputeResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../lib/security";
import { releaseOrderEscrow } from "../lib/settlement";

const router: IRouter = Router();
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export async function hydrateOrders(orderRows: (typeof ordersTable.$inferSelect)[]) {
  if (orderRows.length === 0) return [];
  const allUsers = await db.select({ id: usersTable.id, username: usersTable.username }).from(usersTable);
  const userMap = new Map(allUsers.map((u) => [u.id, u.username]));
  const allAuctions = await db
    .select({
      id: auctionsTable.id,
      title: auctionsTable.title,
      imageUrls: auctionsTable.imageUrls,
    })
    .from(auctionsTable);
  const auctionMap = new Map(allAuctions.map((a) => [a.id, a]));

  return orderRows.map((o) => {
    const auc = auctionMap.get(o.auctionId);
    let shippingAddress = null;
    if (o.shippingAddressJson) {
      try {
        shippingAddress = JSON.parse(o.shippingAddressJson);
      } catch {
        shippingAddress = null;
      }
    }
    return {
      id: o.id,
      auctionId: o.auctionId,
      auctionTitle: auc?.title ?? `Auction #${o.auctionId}`,
      auctionImageUrl: auc?.imageUrls[0] ?? "/images/watch.png",
      buyerId: o.buyerId,
      buyerUsername: userMap.get(o.buyerId) ?? "buyer",
      sellerId: o.sellerId,
      sellerUsername: userMap.get(o.sellerId) ?? "seller",
      finalPriceCents: o.finalPriceCents,
      platformFeeCents: o.platformFeeCents,
      sellerPayoutCents: o.sellerPayoutCents,
      status: o.status as
        | "escrow_held"
        | "shipped"
        | "completed_paid"
        | "disputed"
        | "refunded_buyer",
      carrier: o.carrier ?? null,
      trackingNumber: o.trackingNumber ?? null,
      shippedAt: o.shippedAt ?? null,
      shipByAt: o.shipByAt,
      autoReleaseAt: o.autoReleaseAt ?? null,
      deliveredConfirmedAt: o.deliveredConfirmedAt ?? null,
      shippingAddress,
      disputeReason: o.disputeReason ?? null,
      disputeDetails: o.disputeDetails ?? null,
      disputeResolutionNotes: o.disputeResolutionNotes ?? null,
      createdAt: o.createdAt,
    };
  });
}

router.get("/orders", requireAuth, async (req, res): Promise<void> => {
  const query = ListOrdersQueryParams.safeParse(req.query);
  const userId = req.currentUser!.id;
  const roleFilter = query.success ? query.data.role : undefined;

  const whereClause =
    roleFilter === "buyer"
      ? eq(ordersTable.buyerId, userId)
      : roleFilter === "seller"
        ? eq(ordersTable.sellerId, userId)
        : or(eq(ordersTable.buyerId, userId), eq(ordersTable.sellerId, userId));

  const rows = await db
    .select()
    .from(ordersTable)
    .where(whereClause)
    .orderBy(desc(ordersTable.createdAt));

  const hydrated = await hydrateOrders(rows);
  res.json(ListOrdersResponse.parse(hydrated));
});

router.get("/orders/:id", requireAuth, async (req, res): Promise<void> => {
  const params = GetOrderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid order id" });
    return;
  }

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.id, params.data.id))
    .limit(1);

  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }

  const user = req.currentUser!;
  if (
    order.buyerId !== user.id &&
    order.sellerId !== user.id &&
    user.role !== "admin"
  ) {
    res.status(403).json({ error: "Not authorized to view this order" });
    return;
  }

  const [hydrated] = await hydrateOrders([order]);
  res.json(GetOrderResponse.parse(hydrated));
});

router.post(
  "/orders/:id/shipping-address",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = SubmitShippingAddressParams.safeParse(req.params);
    const parsed = SubmitShippingAddressBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Valid shipping address fields are required" });
      return;
    }

    const [order] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, params.data.id))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    if (order.buyerId !== req.currentUser!.id) {
      res.status(403).json({ error: "Only the winning buyer can set the shipping address" });
      return;
    }

    const [updated] = await db
      .update(ordersTable)
      .set({ shippingAddressJson: JSON.stringify(parsed.data) })
      .where(eq(ordersTable.id, order.id))
      .returning();

    const [hydrated] = await hydrateOrders([updated]);
    res.json(SubmitShippingAddressResponse.parse(hydrated));
  },
);

router.post("/orders/:id/ship", requireAuth, async (req, res): Promise<void> => {
  const params = ShipOrderParams.safeParse(req.params);
  const parsed = ShipOrderBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Carrier and tracking number are required" });
    return;
  }

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.id, params.data.id))
    .limit(1);

  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  if (order.sellerId !== req.currentUser!.id && req.currentUser!.role !== "admin") {
    res.status(403).json({ error: "Only the seller can mark this order shipped" });
    return;
  }
  if (order.status !== "escrow_held") {
    res.status(400).json({ error: "Order is not awaiting shipment" });
    return;
  }

  const now = new Date();
  const autoReleaseAt = new Date(now.getTime() + SEVEN_DAYS_MS);
  const [updated] = await db
    .update(ordersTable)
    .set({
      status: "shipped",
      carrier: parsed.data.carrier.trim(),
      trackingNumber: parsed.data.trackingNumber.trim(),
      shippedAt: now,
      autoReleaseAt,
    })
    .where(eq(ordersTable.id, order.id))
    .returning();

  await db.insert(notificationsTable).values({
    userId: order.buyerId,
    type: "shipped",
    title: "Your collectible has shipped",
    message: `Order #${order.id} shipped via ${parsed.data.carrier.trim()} (Tracking: ${parsed.data.trackingNumber.trim()}). Confirm receipt once it arrives.`,
    auctionId: order.auctionId,
    orderId: order.id,
    emailDispatched: true,
  });

  const [hydrated] = await hydrateOrders([updated]);
  res.json(ShipOrderResponse.parse(hydrated));
});

router.post(
  "/orders/:id/confirm-receipt",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ConfirmOrderReceiptParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Invalid order id" });
      return;
    }

    const [order] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, params.data.id))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    if (order.buyerId !== req.currentUser!.id) {
      res.status(403).json({ error: "Only the buyer can confirm receipt" });
      return;
    }
    if (order.status !== "shipped" && order.status !== "escrow_held") {
      res.status(400).json({ error: "Order cannot be confirmed in its current state" });
      return;
    }

    await releaseOrderEscrow(order.id, "buyer_confirmed");
    const [refreshed] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, order.id));
    const [hydrated] = await hydrateOrders([refreshed]);
    res.json(ConfirmOrderReceiptResponse.parse(hydrated));
  },
);

router.post(
  "/orders/:id/dispute",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = OpenOrderDisputeParams.safeParse(req.params);
    const parsed = OpenOrderDisputeBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Dispute reason and details are required" });
      return;
    }

    const [order] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, params.data.id))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    if (order.buyerId !== req.currentUser!.id && order.sellerId !== req.currentUser!.id) {
      res.status(403).json({ error: "Not authorized to dispute this order" });
      return;
    }
    if (order.status !== "escrow_held" && order.status !== "shipped") {
      res.status(400).json({ error: "Only active escrow or shipped orders can be disputed" });
      return;
    }

    const [updated] = await db
      .update(ordersTable)
      .set({
        status: "disputed",
        disputeReason: parsed.data.reason.trim(),
        disputeDetails: parsed.data.details.trim(),
      })
      .where(eq(ordersTable.id, order.id))
      .returning();

    const admins = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.role, "admin"));

    if (admins.length > 0) {
      await db.insert(notificationsTable).values(
        admins.map((a) => ({
          userId: a.id,
          type: "dispute",
          title: "Order dispute opened — payout frozen",
          message: `Order #${order.id} disputed: ${parsed.data.reason.trim()}`,
          auctionId: order.auctionId,
          orderId: order.id,
          emailDispatched: true,
        })),
      );
    }

    const [hydrated] = await hydrateOrders([updated]);
    res.json(OpenOrderDisputeResponse.parse(hydrated));
  },
);

export default router;
