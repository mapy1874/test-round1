import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const auctionsTable = pgTable("auctions", {
  id: serial("id").primaryKey(),
  sellerId: integer("seller_id")
    .notNull()
    .references(() => usersTable.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  condition: text("condition").notNull(),
  imageUrls: text("image_urls").array().notNull(),
  startingPriceCents: integer("starting_price_cents").notNull(),
  reservePriceCents: integer("reserve_price_cents"),
  currentPriceCents: integer("current_price_cents").notNull(),
  highestBidderId: integer("highest_bidder_id").references(() => usersTable.id),
  bidCount: integer("bid_count").notNull().default(0),
  status: text("status").notNull().default("live"), // live | settled_sold | settled_unsold | cancelled
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  extendedCount: integer("extended_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const bidsTable = pgTable("bids", {
  id: serial("id").primaryKey(),
  auctionId: integer("auction_id")
    .notNull()
    .references(() => auctionsTable.id, { onDelete: "cascade" }),
  bidderId: integer("bidder_id")
    .notNull()
    .references(() => usersTable.id),
  amountCents: integer("amount_cents").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  ipAddress: text("ip_address"),
  triggeredAntiSniping: boolean("triggered_anti_sniping")
    .notNull()
    .default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertAuctionSchema = createInsertSchema(auctionsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertAuction = z.infer<typeof insertAuctionSchema>;
export type Auction = typeof auctionsTable.$inferSelect;
export type Bid = typeof bidsTable.$inferSelect;
