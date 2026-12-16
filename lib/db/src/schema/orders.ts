import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { auctionsTable } from "./auctions";

export const ordersTable = pgTable("orders", {
  id: serial("id").primaryKey(),
  auctionId: integer("auction_id")
    .notNull()
    .unique()
    .references(() => auctionsTable.id),
  buyerId: integer("buyer_id")
    .notNull()
    .references(() => usersTable.id),
  sellerId: integer("seller_id")
    .notNull()
    .references(() => usersTable.id),
  finalPriceCents: integer("final_price_cents").notNull(),
  platformFeeCents: integer("platform_fee_cents").notNull(),
  sellerPayoutCents: integer("seller_payout_cents").notNull(),
  status: text("status").notNull().default("escrow_held"), // escrow_held | shipped | completed_paid | disputed | refunded_buyer
  carrier: text("carrier"),
  trackingNumber: text("tracking_number"),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  shipByAt: timestamp("ship_by_at", { withTimezone: true }).notNull(),
  autoReleaseAt: timestamp("auto_release_at", { withTimezone: true }),
  deliveredConfirmedAt: timestamp("delivered_confirmed_at", {
    withTimezone: true,
  }),
  shippingAddressJson: text("shipping_address_json"),
  disputeReason: text("dispute_reason"),
  disputeDetails: text("dispute_details"),
  disputeResolutionNotes: text("dispute_resolution_notes"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type OrderRow = typeof ordersTable.$inferSelect;
