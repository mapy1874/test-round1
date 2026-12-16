import { pgTable, serial, text, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { productVariantsTable } from "./catalog";

export const addressesTable = pgTable("addresses", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  label: text("label").notNull(),
  fullName: text("full_name").notNull(),
  line1: text("line1").notNull(),
  line2: text("line2"),
  postalCode: text("postal_code").notNull(),
  city: text("city").notNull(),
  countryCode: text("country_code").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const ordersTable = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  userId: text("user_id"),
  guestEmail: text("guest_email"),
  status: text("status").notNull().default("pending"), // pending | paid | shipped | delivered | cancelled | refunded
  currency: text("currency").notNull(), // EUR | CHF (immutable once created)
  subtotalCents: integer("subtotal_cents").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  shippingCents: integer("shipping_cents").notNull().default(0),
  taxCents: integer("tax_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull(),
  refundedCents: integer("refunded_cents").notNull().default(0),
  promoCode: text("promo_code"),
  promoCodeId: integer("promo_code_id"),
  shippingFullName: text("shipping_full_name"),
  shippingLine1: text("shipping_line1"),
  shippingLine2: text("shipping_line2"),
  shippingPostalCode: text("shipping_postal_code"),
  shippingCity: text("shipping_city").notNull(),
  shippingCountryCode: text("shipping_country_code").notNull(),
  trackingNumber: text("tracking_number"),
  trackingCarrier: text("tracking_carrier"),
  stripeSessionId: text("stripe_session_id").unique(),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  cartId: integer("cart_id"),
  reservationExpiresAt: timestamp("reservation_expires_at"),
  anonymizedAt: timestamp("anonymized_at"),
  paidAt: timestamp("paid_at"),
  shippedAt: timestamp("shipped_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const orderItemsTable = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  variantId: integer("variant_id"),
  sku: text("sku").notNull(),
  productName: text("product_name").notNull(),
  variantName: text("variant_name").notNull(),
  quantity: integer("quantity").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
  lineTotalCents: integer("line_total_cents").notNull(),
});

export const stockReservationsTable = pgTable("stock_reservations", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  variantId: integer("variant_id")
    .notNull()
    .references(() => productVariantsTable.id, { onDelete: "cascade" }),
  quantity: integer("quantity").notNull(),
  status: text("status").notNull().default("active"), // active | committed | released
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
