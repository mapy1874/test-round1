import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const walletBalancesTable = pgTable("wallet_balances", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  availableCents: integer("available_cents").notNull().default(0),
  heldCents: integer("held_cents").notNull().default(0),
  escrowCents: integer("escrow_cents").notNull().default(0),
  sellerPayoutsCents: integer("seller_payouts_cents").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const ledgerEntriesTable = pgTable("ledger_entries", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => usersTable.id),
  entryType: text("entry_type").notNull(), // credit_purchase | credit_refund | bid_hold | bid_release | escrow_capture | seller_payout | platform_fee | dispute_refund
  debitAccount: text("debit_account").notNull(),
  creditAccount: text("credit_account").notNull(),
  amountCents: integer("amount_cents").notNull(),
  auctionId: integer("auction_id"),
  orderId: integer("order_id"),
  idempotencyKey: text("idempotency_key").unique(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type WalletBalance = typeof walletBalancesTable.$inferSelect;
export type LedgerEntryRow = typeof ledgerEntriesTable.$inferSelect;
