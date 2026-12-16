import { pgSchema, uuid, text, timestamp, boolean, unique, index, check, pgPolicy } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const dealflow = pgSchema("dealflow");
export const users = dealflow.table("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  verified: boolean("verified").notNull().default(false),
  demo: boolean("demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const workspaces = dealflow.table("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  demo: boolean("demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
}, t => [pgPolicy("workspace_isolation", { for:"all",to:"public",
  using:sql`${t.id} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
  withCheck:sql`${t.id} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
})]).enableRLS();
export const members = dealflow.table("members", {
  id: uuid("id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
}, t => [
  unique("member_workspace_identity").on(t.workspaceId, t.id),
  check("valid_member_role", sql`${t.role} in ('admin','member')`),
  pgPolicy("member_isolation", {for:"all",to:"public",
    using:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid OR ${t.id} = nullif(current_setting('app.user_id', true), '')::uuid`,
    withCheck:sql`${t.workspaceId} = nullif(current_setting('app.workspace_id', true), '')::uuid`,
  }),
]).enableRLS();
export const sessions = dealflow.table("sessions", {
  hash: text("hash").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  csrf: text("csrf").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [index("session_user").on(t.userId)]);
export const authTokens = dealflow.table("auth_tokens", {
  hash: text("hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
export const rateLimits = dealflow.table("rate_limits", {
  key: text("key").primaryKey(),
  count: text("count").notNull().default("1"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
