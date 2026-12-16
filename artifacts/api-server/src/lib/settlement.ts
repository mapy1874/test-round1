import { eq, and, lte, sql } from "drizzle-orm";
import {
  db,
  auctionsTable,
  walletBalancesTable,
  ledgerEntriesTable,
  ordersTable,
  notificationsTable,
  usersTable,
} from "@workspace/db";
import { logger } from "./logger";
import { broadcastAuctionEvent } from "./ws";
import { maskUsername } from "./security";

const PLATFORM_FEE_BPS = 800; // 8.00%
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export async function runSettlementSweep(): Promise<{
  settledAuctions: number;
  autoReleasedOrders: number;
  sweptAt: Date;
}> {
  const now = new Date();
  let settledAuctions = 0;
  let autoReleasedOrders = 0;

  // 1. Find expired live auctions
  const dueAuctions = await db
    .select({ id: auctionsTable.id })
    .from(auctionsTable)
    .where(
      and(eq(auctionsTable.status, "live"), lte(auctionsTable.endsAt, now)),
    );

  for (const row of dueAuctions) {
    try {
      const settled = await settleSingleAuction(row.id);
      if (settled) {
        settledAuctions += 1;
      }
    } catch (err) {
      logger.error({ err, auctionId: row.id }, "Failed to settle auction");
    }
  }

  // 2. Auto-release shipped orders past 7-day autoReleaseAt window
  const dueOrders = await db
    .select({ id: ordersTable.id })
    .from(ordersTable)
    .where(
      and(
        eq(ordersTable.status, "shipped"),
        lte(ordersTable.autoReleaseAt, now),
      ),
    );

  for (const ord of dueOrders) {
    try {
      const released = await releaseOrderEscrow(ord.id, "auto_7day");
      if (released) {
        autoReleasedOrders += 1;
      }
    } catch (err) {
      logger.error({ err, orderId: ord.id }, "Failed to auto-release order");
    }
  }

  return { settledAuctions, autoReleasedOrders, sweptAt: new Date() };
}

export async function settleSingleAuction(auctionId: number): Promise<boolean> {
  let broadcastPayload: Record<string, unknown> | null = null;

  const settled = await db.transaction(async (tx) => {
    const locked = await tx.execute(
      sql`SELECT * FROM auctions WHERE id = ${auctionId} FOR UPDATE`,
    );
    const auction = locked.rows[0] as
      | {
          id: number;
          seller_id: number;
          title: string;
          current_price_cents: number;
          reserve_price_cents: number | null;
          highest_bidder_id: number | null;
          bid_count: number;
          status: string;
          ends_at: Date;
        }
      | undefined;

    if (!auction || auction.status !== "live") {
      return false;
    }
    if (new Date(auction.ends_at).getTime() > Date.now()) {
      return false;
    }

    const hasWinner =
      auction.highest_bidder_id !== null && auction.bid_count > 0;
    const reserveMet =
      hasWinner &&
      (auction.reserve_price_cents === null ||
        auction.current_price_cents >= auction.reserve_price_cents);

    if (hasWinner && reserveMet && auction.highest_bidder_id !== null) {
      const winnerId = auction.highest_bidder_id;
      const finalPrice = auction.current_price_cents;
      const platformFee = Math.round((finalPrice * PLATFORM_FEE_BPS) / 10000);
      const sellerPayout = finalPrice - platformFee;
      const shipByAt = new Date(Date.now() + FIVE_DAYS_MS);

      await tx
        .update(auctionsTable)
        .set({ status: "settled_sold" })
        .where(eq(auctionsTable.id, auction.id));

      const [order] = await tx
        .insert(ordersTable)
        .values({
          auctionId: auction.id,
          buyerId: winnerId,
          sellerId: auction.seller_id,
          finalPriceCents: finalPrice,
          platformFeeCents: platformFee,
          sellerPayoutCents: sellerPayout,
          status: "escrow_held",
          shipByAt,
        })
        .returning();

      // Lock winner wallet and move held -> escrow
      await tx.execute(
        sql`SELECT * FROM wallet_balances WHERE user_id = ${winnerId} FOR UPDATE`,
      );
      await tx
        .update(walletBalancesTable)
        .set({
          heldCents: sql`GREATEST(0, ${walletBalancesTable.heldCents} - ${finalPrice})`,
          escrowCents: sql`${walletBalancesTable.escrowCents} + ${finalPrice}`,
        })
        .where(eq(walletBalancesTable.userId, winnerId));

      await tx.insert(ledgerEntriesTable).values({
        userId: winnerId,
        entryType: "escrow_capture",
        debitAccount: `user:${winnerId}:held`,
        creditAccount: `order:${order.id}:escrow`,
        amountCents: finalPrice,
        auctionId: auction.id,
        orderId: order.id,
        idempotencyKey: `settle-auction-${auction.id}`,
        description: `Winning bid captured into escrow for "${auction.title}"`,
      });

      await tx.insert(notificationsTable).values([
        {
          userId: winnerId,
          type: "won",
          title: "You won the auction",
          message: `You won "${auction.title}" for $${(finalPrice / 100).toFixed(2)}. Please submit your shipping address.`,
          auctionId: auction.id,
          orderId: order.id,
          emailDispatched: true,
        },
        {
          userId: auction.seller_id,
          type: "sold",
          title: "Your collectible sold",
          message: `"${auction.title}" closed at $${(finalPrice / 100).toFixed(2)}. Ship with tracking within 5 days.`,
          auctionId: auction.id,
          orderId: order.id,
          emailDispatched: true,
        },
      ]);

      const [winner] = await tx
        .select({ username: usersTable.username })
        .from(usersTable)
        .where(eq(usersTable.id, winnerId));

      broadcastPayload = {
        type: "auction_settled",
        auctionId: auction.id,
        status: "settled_sold",
        winnerMaskedUsername: winner ? maskUsername(winner.username) : null,
        orderId: order.id,
      };
      return true;
    } else {
      // Unsold — release highest bidder's hold if any
      await tx
        .update(auctionsTable)
        .set({ status: "settled_unsold" })
        .where(eq(auctionsTable.id, auction.id));

      if (auction.highest_bidder_id !== null && auction.bid_count > 0) {
        const bidderId = auction.highest_bidder_id;
        const holdAmount = auction.current_price_cents;
        await tx.execute(
          sql`SELECT * FROM wallet_balances WHERE user_id = ${bidderId} FOR UPDATE`,
        );
        await tx
          .update(walletBalancesTable)
          .set({
            heldCents: sql`GREATEST(0, ${walletBalancesTable.heldCents} - ${holdAmount})`,
            availableCents: sql`${walletBalancesTable.availableCents} + ${holdAmount}`,
          })
          .where(eq(walletBalancesTable.userId, bidderId));

        await tx.insert(ledgerEntriesTable).values({
          userId: bidderId,
          entryType: "bid_release",
          debitAccount: `user:${bidderId}:held`,
          creditAccount: `user:${bidderId}:available`,
          amountCents: holdAmount,
          auctionId: auction.id,
          idempotencyKey: `unsold-release-${auction.id}`,
          description: `Reserve not met — credit hold released for "${auction.title}"`,
        });
      }

      await tx.insert(notificationsTable).values({
        userId: auction.seller_id,
        type: "system",
        title: "Auction ended without sale",
        message: `"${auction.title}" closed without meeting its reserve price.`,
        auctionId: auction.id,
        emailDispatched: true,
      });

      broadcastPayload = {
        type: "auction_settled",
        auctionId: auction.id,
        status: "settled_unsold",
        winnerMaskedUsername: null,
      };
      return true;
    }
  });

  if (settled && broadcastPayload) {
    broadcastAuctionEvent(auctionId, broadcastPayload);
  }
  return settled;
}

export async function releaseOrderEscrow(
  orderId: number,
  reason: "buyer_confirmed" | "auto_7day" | "admin_release",
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute(
      sql`SELECT * FROM orders WHERE id = ${orderId} FOR UPDATE`,
    );
    const order = locked.rows[0] as
      | {
          id: number;
          auction_id: number;
          buyer_id: number;
          seller_id: number;
          final_price_cents: number;
          platform_fee_cents: number;
          seller_payout_cents: number;
          status: string;
        }
      | undefined;

    if (!order) return false;
    if (
      order.status !== "shipped" &&
      order.status !== "escrow_held" &&
      !(reason === "admin_release" && order.status === "disputed")
    ) {
      return false;
    }

    await tx
      .update(ordersTable)
      .set({
        status: "completed_paid",
        deliveredConfirmedAt: new Date(),
      })
      .where(eq(ordersTable.id, order.id));

    // Decrement buyer escrow
    await tx.execute(
      sql`SELECT * FROM wallet_balances WHERE user_id = ${order.buyer_id} FOR UPDATE`,
    );
    await tx
      .update(walletBalancesTable)
      .set({
        escrowCents: sql`GREATEST(0, ${walletBalancesTable.escrowCents} - ${order.final_price_cents})`,
      })
      .where(eq(walletBalancesTable.userId, order.buyer_id));

    // Credit seller payout
    await tx
      .insert(walletBalancesTable)
      .values({ userId: order.seller_id })
      .onConflictDoNothing();
    await tx.execute(
      sql`SELECT * FROM wallet_balances WHERE user_id = ${order.seller_id} FOR UPDATE`,
    );
    await tx
      .update(walletBalancesTable)
      .set({
        sellerPayoutsCents: sql`${walletBalancesTable.sellerPayoutsCents} + ${order.seller_payout_cents}`,
        availableCents: sql`${walletBalancesTable.availableCents} + ${order.seller_payout_cents}`,
      })
      .where(eq(walletBalancesTable.userId, order.seller_id));

    await tx.insert(ledgerEntriesTable).values([
      {
        userId: order.seller_id,
        entryType: "seller_payout",
        debitAccount: `order:${order.id}:escrow`,
        creditAccount: `user:${order.seller_id}:payout`,
        amountCents: order.seller_payout_cents,
        auctionId: order.auction_id,
        orderId: order.id,
        idempotencyKey: `order-payout-${order.id}`,
        description: `Escrow released to seller (${reason})`,
      },
      {
        userId: order.seller_id,
        entryType: "platform_fee",
        debitAccount: `order:${order.id}:escrow`,
        creditAccount: "platform:fees",
        amountCents: order.platform_fee_cents,
        auctionId: order.auction_id,
        orderId: order.id,
        idempotencyKey: `order-fee-${order.id}`,
        description: `8% BidPulse marketplace fee on order #${order.id}`,
      },
    ]);

    await tx.insert(notificationsTable).values({
      userId: order.seller_id,
      type: "paid",
      title: "Payout released",
      message: `$${(order.seller_payout_cents / 100).toFixed(2)} has been released to your balance for order #${order.id}.`,
      auctionId: order.auction_id,
      orderId: order.id,
      emailDispatched: true,
    });

    return true;
  });
}

let sweepTimer: ReturnType<typeof setInterval> | null = null;

export function startSettlementWorker(): void {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    void runSettlementSweep().catch((err) => {
      logger.error({ err }, "Settlement sweep tick failed");
    });
  }, 5000);
  logger.info("Idempotent auction settlement worker started (5s interval)");
}
