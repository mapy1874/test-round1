import { pgTable, serial, text, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";

export const auditLogsTable = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  adminUserId: text("admin_user_id").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  summary: text("summary"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const webhookEventsTable = pgTable("webhook_events", {
  id: serial("id").primaryKey(),
  stripeEventId: text("stripe_event_id").notNull().unique(),
  eventType: text("event_type").notNull(),
  processedAt: timestamp("processed_at").notNull().defaultNow(),
});

export const emailNotificationsTable = pgTable("email_notifications", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id"),
  recipientHash: text("recipient_hash").notNull(),
  emailType: text("email_type").notNull(), // confirmation | shipment | refund
  subject: text("subject").notNull(),
  status: text("status").notNull().default("queued"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const cookieConsentsTable = pgTable("cookie_consents", {
  id: serial("id").primaryKey(),
  subjectKey: text("subject_key").notNull().unique(),
  essential: boolean("essential").notNull().default(true),
  analytics: boolean("analytics").notNull().default(false),
  marketing: boolean("marketing").notNull().default(false),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
