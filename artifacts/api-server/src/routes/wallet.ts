import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { eq, desc, sql } from "drizzle-orm";
import { db, walletBalancesTable, ledgerEntriesTable } from "@workspace/db";
import {
  GetWalletResponse,
  ListLedgerEntriesResponse,
  PurchaseCreditsBody,
  PurchaseCreditsResponse,
  RefundCreditsBody,
  RefundCreditsResponse,
} from "@workspace/api-zod";
import { requireAuth, createRateLimiter } from "../lib/security";

const router: IRouter = Router();
const moneyRateLimit = createRateLimiter("money", 15, 60_000);

function serializeWallet(w: {
  availableCents: number;
  heldCents: number;
  escrowCents: number;
  sellerPayoutsCents: number;
}) {
  return {
    availableCents: w.availableCents,
    heldCents: w.heldCents,
    totalCents: w.availableCents + w.heldCents,
    escrowCents: w.escrowCents,
    sellerPayoutsCents: w.sellerPayoutsCents,
  };
}

function serializeLedger(e: typeof ledgerEntriesTable.$inferSelect) {
  return {
    id: e.id,
    entryType: e.entryType as
      | "credit_purchase"
      | "credit_refund"
      | "bid_hold"
      | "bid_release"
      | "escrow_capture"
      | "seller_payout"
      | "platform_fee"
      | "dispute_refund",
    debitAccount: e.debitAccount,
    creditAccount: e.creditAccount,
    amountCents: e.amountCents,
    auctionId: e.auctionId ?? null,
    orderId: e.orderId ?? null,
    idempotencyKey: e.idempotencyKey ?? null,
    description: e.description,
    createdAt: e.createdAt,
  };
}

router.get("/wallet", requireAuth, async (req, res): Promise<void> => {
  const userId = req.currentUser!.id;
  await db
    .insert(walletBalancesTable)
    .values({ userId })
    .onConflictDoNothing();

  const [wallet] = await db
    .select()
    .from(walletBalancesTable)
    .where(eq(walletBalancesTable.userId, userId));

  res.json(GetWalletResponse.parse(serializeWallet(wallet)));
});

router.get("/wallet/ledger", requireAuth, async (req, res): Promise<void> => {
  const userId = req.currentUser!.id;
  const entries = await db
    .select()
    .from(ledgerEntriesTable)
    .where(eq(ledgerEntriesTable.userId, userId))
    .orderBy(desc(ledgerEntriesTable.createdAt), desc(ledgerEntriesTable.id));

  res.json(ListLedgerEntriesResponse.parse(entries.map(serializeLedger)));
});

router.post(
  "/wallet/purchase",
  requireAuth,
  moneyRateLimit,
  async (req, res): Promise<void> => {
    const parsed = PurchaseCreditsBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid purchase amount" });
      return;
    }

    const userId = req.currentUser!.id;
    const { amountCents, idempotencyKey } = parsed.data;

    const outcome = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(ledgerEntriesTable)
        .where(eq(ledgerEntriesTable.idempotencyKey, idempotencyKey))
        .limit(1);

      await tx
        .insert(walletBalancesTable)
        .values({ userId })
        .onConflictDoNothing();
      await tx.execute(
        sql`SELECT * FROM wallet_balances WHERE user_id = ${userId} FOR UPDATE`,
      );

      if (existing) {
        const [wallet] = await tx
          .select()
          .from(walletBalancesTable)
          .where(eq(walletBalancesTable.userId, userId));
        return { wallet, entry: existing };
      }

      const [wallet] = await tx
        .update(walletBalancesTable)
        .set({
          availableCents: sql`${walletBalancesTable.availableCents} + ${amountCents}`,
        })
        .where(eq(walletBalancesTable.userId, userId))
        .returning();

      const [entry] = await tx
        .insert(ledgerEntriesTable)
        .values({
          userId,
          entryType: "credit_purchase",
          debitAccount: "stripe:checkout",
          creditAccount: `user:${userId}:available`,
          amountCents,
          idempotencyKey,
          description: `Prepaid credits purchased via Stripe Checkout ($${(amountCents / 100).toFixed(2)})`,
        })
        .returning();

      return { wallet, entry };
    });

    res.status(201).json(
      PurchaseCreditsResponse.parse({
        receiptId: `ch_bp_${crypto.randomBytes(6).toString("hex")}`,
        checkoutMode: "stripe_checkout_sandbox",
        wallet: serializeWallet(outcome.wallet),
        ledgerEntry: serializeLedger(outcome.entry),
      }),
    );
  },
);

router.post(
  "/wallet/refund",
  requireAuth,
  moneyRateLimit,
  async (req, res): Promise<void> => {
    const parsed = RefundCreditsBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid refund amount" });
      return;
    }

    const userId = req.currentUser!.id;
    const { amountCents, idempotencyKey, reason } = parsed.data;

    const outcome = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(ledgerEntriesTable)
        .where(eq(ledgerEntriesTable.idempotencyKey, idempotencyKey))
        .limit(1);

      await tx
        .insert(walletBalancesTable)
        .values({ userId })
        .onConflictDoNothing();
      await tx.execute(
        sql`SELECT * FROM wallet_balances WHERE user_id = ${userId} FOR UPDATE`,
      );

      const [wallet] = await tx
        .select()
        .from(walletBalancesTable)
        .where(eq(walletBalancesTable.userId, userId));

      if (existing) {
        return { ok: true as const, wallet, entry: existing };
      }

      if (wallet.availableCents < amountCents) {
        return {
          ok: false as const,
          error: `Only $${(wallet.availableCents / 100).toFixed(2)} in unused available credits can be refunded. Held bids cannot be refunded until released.`,
        };
      }

      const [updatedWallet] = await tx
        .update(walletBalancesTable)
        .set({
          availableCents: sql`${walletBalancesTable.availableCents} - ${amountCents}`,
        })
        .where(eq(walletBalancesTable.userId, userId))
        .returning();

      const [entry] = await tx
        .insert(ledgerEntriesTable)
        .values({
          userId,
          entryType: "credit_refund",
          debitAccount: `user:${userId}:available`,
          creditAccount: "stripe:refund",
          amountCents,
          idempotencyKey,
          description: reason
            ? `Unused credits refunded to original payment method (${reason})`
            : "Unused credits refunded to original payment method",
        })
        .returning();

      return { ok: true as const, wallet: updatedWallet, entry };
    });

    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error });
      return;
    }

    res.json(
      RefundCreditsResponse.parse({
        refundId: `re_bp_${crypto.randomBytes(6).toString("hex")}`,
        wallet: serializeWallet(outcome.wallet),
        ledgerEntry: serializeLedger(outcome.entry),
      }),
    );
  },
);

export default router;
