import { pgTable, text, boolean, timestamp } from "drizzle-orm/pg-core";

export const usersTable = pgTable("users", {
  id: text("id").primaryKey(), // Clerk user ID
  email: text("email").notNull(),
  fullName: text("full_name"),
  role: text("role").notNull().default("customer"), // 'customer' | 'admin'
  preferredCurrency: text("preferred_currency").notNull().default("EUR"),
  totpSecret: text("totp_secret"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type UserRecord = typeof usersTable.$inferSelect;
export type InsertUserRecord = typeof usersTable.$inferInsert;
