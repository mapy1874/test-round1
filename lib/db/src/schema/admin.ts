import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { auctionsTable } from "./auctions";

export const shillFlagsTable = pgTable("shill_flags", {
  id: serial("id").primaryKey(),
  auctionId: integer("auction_id")
    .notNull()
    .references(() => auctionsTable.id, { onDelete: "cascade" }),
  suspectUserId: integer("suspect_user_id")
    .notNull()
    .references(() => usersTable.id),
  reason: text("reason").notNull(),
  severity: text("severity").notNull().default("medium"), // medium | high
  status: text("status").notNull().default("open"), // open | dismissed | confirmed_suspended
  reviewNotes: text("review_notes"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const adminAuditLogsTable = pgTable("admin_audit_logs", {
  id: serial("id").primaryKey(),
  adminUserId: integer("admin_user_id")
    .notNull()
    .references(() => usersTable.id),
  adminUsername: text("admin_username").notNull(),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  details: text("details").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type ShillFlagRow = typeof shillFlagsTable.$inferSelect;
export type AdminAuditLogRow = typeof adminAuditLogsTable.$inferSelect;
