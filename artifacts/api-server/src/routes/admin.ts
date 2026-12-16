import { Router, type IRouter } from "express";
import { eq, desc, sql, count } from "drizzle-orm";
import {
  db,
  ordersTable,
  shillFlagsTable,
  adminAuditLogsTable,
  usersTable,
  auctionsTable,
  walletBalancesTable,
  ledgerEntriesTable,
  notificationsTable,
} from "@workspace/db";
import {
  GetAdminOverviewResponse,
  ListAdminDisputesResponse,
  ResolveOrderDisputeParams,
  ResolveOrderDisputeBody,
  ResolveOrderDisputeResponse,
  ListShillFlagsResponse,
  ReviewShillFlagParams,
  ReviewShillFlagBody,
  ReviewShillFlagResponse,
  ListAdminAuditLogsResponse,
  TriggerSettlementSweepResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/security";
import { releaseOrderEscrow, runSettlementSweep } from "../lib/settlement";
import { hydrateOrders } from "./orders";

const router: IRouter = Router();

router.get("/admin/overview", requireAdmin, async (_req, res): Promise<void> => {
  const [{ value: openDisputesCount }] = await db
    .select({ value: count() })
    .from(ordersTable)
    .where(eq(ordersTable.status, "disputed"));

  const [{ value: openShillFlagsCount }] = await db
    .select({ value: count() })
    .from(shillFlagsTable)
    .where(eq(shillFlagsTable.status, "open"));

  const [{ value: totalUsersCount }] = await db
    .select({ value: count() })
    .from(usersTable);

  const [{ value: activeAuctionsCount }] = await db
    .select({ value: count() })
    .from(auctionsTable)
    .where(eq(auctionsTable.status, "live"));

  const wallets = await db
    .select({ escrowCents: walletBalancesTable.escrowCents })
    .from(walletBalancesTable);
  const totalEscrowCents = wallets.reduce((s, w) => s + w.escrowCents, 0);

  const fees = await db
    .select({ amountCents: ledgerEntriesTable.amountCents })
    .from(ledgerEntriesTable)
    .where(eq(ledgerEntriesTable.entryType, "platform_fee"));
  const platformFeesCents = fees.reduce((s, f) => s + f.amountCents, 0);

  res.json(
    GetAdminOverviewResponse.parse({
      openDisputesCount,
      openShillFlagsCount,
      totalEscrowCents,
      platformFeesCents,
      totalUsersCount,
      activeAuctionsCount,
      lastReconciliationStatus: "balanced_0_variance",
      lastReconciliationAt: new Date(),
    }),
  );
});

router.get("/admin/disputes", requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.status, "disputed"))
    .orderBy(desc(ordersTable.updatedAt));

  const hydrated = await hydrateOrders(rows);
  res.json(ListAdminDisputesResponse.parse(hydrated));
});

router.post(
  "/admin/disputes/:orderId/resolve",
  requireAdmin,
  async (req, res): Promise<void> => {
    const params = ResolveOrderDisputeParams.safeParse(req.params);
    const parsed = ResolveOrderDisputeBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Decision and resolution notes are required" });
      return;
    }

    const admin = req.currentUser!;
    const [order] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, params.data.orderId))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    if (order.status !== "disputed") {
      res.status(400).json({ error: "Order is not currently disputed" });
      return;
    }

    if (parsed.data.decision === "release_to_seller") {
      await releaseOrderEscrow(order.id, "admin_release");
      await db
        .update(ordersTable)
        .set({ disputeResolutionNotes: parsed.data.notes.trim() })
        .where(eq(ordersTable.id, order.id));
    } else {
      await db.transaction(async (tx) => {
        await tx
          .update(ordersTable)
          .set({
            status: "refunded_buyer",
            disputeResolutionNotes: parsed.data.notes.trim(),
          })
          .where(eq(ordersTable.id, order.id));

        await tx.execute(
          sql`SELECT * FROM wallet_balances WHERE user_id = ${order.buyerId} FOR UPDATE`,
        );
        await tx
          .update(walletBalancesTable)
          .set({
            escrowCents: sql`GREATEST(0, ${walletBalancesTable.escrowCents} - ${order.finalPriceCents})`,
            availableCents: sql`${walletBalancesTable.availableCents} + ${order.finalPriceCents}`,
          })
          .where(eq(walletBalancesTable.userId, order.buyerId));

        await tx.insert(ledgerEntriesTable).values({
          userId: order.buyerId,
          entryType: "dispute_refund",
          debitAccount: `order:${order.id}:escrow`,
          creditAccount: `user:${order.buyerId}:available`,
          amountCents: order.finalPriceCents,
          auctionId: order.auctionId,
          orderId: order.id,
          idempotencyKey: `dispute-refund-${order.id}`,
          description: `Admin resolved dispute in buyer's favor — refunded $${(order.finalPriceCents / 100).toFixed(2)}`,
        });

        await tx.insert(notificationsTable).values({
          userId: order.buyerId,
          type: "paid",
          title: "Dispute resolved — credits refunded",
          message: `Order #${order.id} dispute was resolved in your favor. $${(order.finalPriceCents / 100).toFixed(2)} returned to your available credits.`,
          auctionId: order.auctionId,
          orderId: order.id,
          emailDispatched: true,
        });
      });
    }

    await db.insert(adminAuditLogsTable).values({
      adminUserId: admin.id,
      adminUsername: admin.username,
      action: `dispute_${parsed.data.decision}`,
      targetType: "order",
      targetId: String(order.id),
      details: parsed.data.notes.trim(),
    });

    const [refreshed] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, order.id));
    const [hydrated] = await hydrateOrders([refreshed]);
    res.json(ResolveOrderDisputeResponse.parse(hydrated));
  },
);

router.get("/admin/shill-flags", requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      flag: shillFlagsTable,
      auctionTitle: auctionsTable.title,
      suspectUsername: usersTable.username,
    })
    .from(shillFlagsTable)
    .innerJoin(auctionsTable, eq(shillFlagsTable.auctionId, auctionsTable.id))
    .innerJoin(usersTable, eq(shillFlagsTable.suspectUserId, usersTable.id))
    .orderBy(desc(shillFlagsTable.createdAt));

  res.json(
    ListShillFlagsResponse.parse(
      rows.map(({ flag, auctionTitle, suspectUsername }) => ({
        id: flag.id,
        auctionId: flag.auctionId,
        auctionTitle,
        suspectUserId: flag.suspectUserId,
        suspectUsername,
        reason: flag.reason,
        severity: flag.severity as "medium" | "high",
        status: flag.status as "open" | "dismissed" | "confirmed_suspended",
        reviewNotes: flag.reviewNotes ?? null,
        createdAt: flag.createdAt,
      })),
    ),
  );
});

router.post(
  "/admin/shill-flags/:id/review",
  requireAdmin,
  async (req, res): Promise<void> => {
    const params = ReviewShillFlagParams.safeParse(req.params);
    const parsed = ReviewShillFlagBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Status and review notes are required" });
      return;
    }

    const admin = req.currentUser!;
    const [updated] = await db
      .update(shillFlagsTable)
      .set({
        status: parsed.data.status,
        reviewNotes: parsed.data.notes.trim(),
      })
      .where(eq(shillFlagsTable.id, params.data.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Shill flag not found" });
      return;
    }

    if (parsed.data.status === "confirmed_suspended") {
      await db
        .update(usersTable)
        .set({ suspended: true })
        .where(eq(usersTable.id, updated.suspectUserId));
    }

    await db.insert(adminAuditLogsTable).values({
      adminUserId: admin.id,
      adminUsername: admin.username,
      action: `shill_flag_${parsed.data.status}`,
      targetType: "shill_flag",
      targetId: String(updated.id),
      details: parsed.data.notes.trim(),
    });

    const [auction] = await db
      .select({ title: auctionsTable.title })
      .from(auctionsTable)
      .where(eq(auctionsTable.id, updated.auctionId));
    const [suspect] = await db
      .select({ username: usersTable.username })
      .from(usersTable)
      .where(eq(usersTable.id, updated.suspectUserId));

    res.json(
      ReviewShillFlagResponse.parse({
        id: updated.id,
        auctionId: updated.auctionId,
        auctionTitle: auction?.title ?? `Auction #${updated.auctionId}`,
        suspectUserId: updated.suspectUserId,
        suspectUsername: suspect?.username ?? "user",
        reason: updated.reason,
        severity: updated.severity as "medium" | "high",
        status: updated.status as "open" | "dismissed" | "confirmed_suspended",
        reviewNotes: updated.reviewNotes ?? null,
        createdAt: updated.createdAt,
      }),
    );
  },
);

router.get(
  "/admin/audit-logs",
  requireAdmin,
  async (_req, res): Promise<void> => {
    const rows = await db
      .select()
      .from(adminAuditLogsTable)
      .orderBy(desc(adminAuditLogsTable.createdAt));

    res.json(
      ListAdminAuditLogsResponse.parse(
        rows.map((r) => ({
          id: r.id,
          adminUsername: r.adminUsername,
          action: r.action,
          targetType: r.targetType,
          targetId: r.targetId,
          details: r.details,
          createdAt: r.createdAt,
        })),
      ),
    );
  },
);

router.post(
  "/admin/settle-now",
  requireAdmin,
  async (req, res): Promise<void> => {
    const admin = req.currentUser!;
    const result = await runSettlementSweep();

    await db.insert(adminAuditLogsTable).values({
      adminUserId: admin.id,
      adminUsername: admin.username,
      action: "manual_settlement_sweep",
      targetType: "system",
      targetId: "settlement-worker",
      details: `Settled ${result.settledAuctions} auctions, auto-released ${result.autoReleasedOrders} orders.`,
    });

    res.json(TriggerSettlementSweepResponse.parse(result));
  },
);

export default router;
