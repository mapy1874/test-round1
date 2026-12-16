import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  real,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { productVariantsTable } from "./catalog";

export const shippingRatesTable = pgTable("shipping_rates", {
  id: serial("id").primaryKey(),
  countryCode: text("country_code").notNull().unique(),
  countryName: text("country_name").notNull(),
  currencyDefault: text("currency_default").notNull().default("EUR"),
  flatRateEurCents: integer("flat_rate_eur_cents").notNull(),
  flatRateChfCents: integer("flat_rate_chf_cents").notNull(),
  freeShippingThresholdEurCents: integer("free_shipping_threshold_eur_cents"),
  freeShippingThresholdChfCents: integer("free_shipping_threshold_chf_cents"),
  vatRatePercent: real("vat_rate_percent").notNull(),
  estimatedDays: text("estimated_days").notNull(),
  active: boolean("active").notNull().default(true),
});

export const promoCodesTable = pgTable("promo_codes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  discountType: text("discount_type").notNull(), // 'percentage' | 'fixed_eur_chf'
  value: integer("value").notNull(), // percentage (1-100) or EUR cents
  valueChf: integer("value_chf"), // CHF cents when fixed_eur_chf
  minSpendEurCents: integer("min_spend_eur_cents").notNull().default(0),
  minSpendChfCents: integer("min_spend_chf_cents").notNull().default(0),
  maxUsesTotal: integer("max_uses_total"),
  maxUsesPerCustomer: integer("max_uses_per_customer"),
  usedCount: integer("used_count").notNull().default(0),
  reservedCount: integer("reserved_count").notNull().default(0),
  startsAt: timestamp("starts_at"),
  endsAt: timestamp("ends_at"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const promoRedemptionsTable = pgTable("promo_redemptions", {
  id: serial("id").primaryKey(),
  promoCodeId: integer("promo_code_id")
    .notNull()
    .references(() => promoCodesTable.id, { onDelete: "cascade" }),
  orderId: integer("order_id").notNull(),
  customerKey: text("customer_key").notNull(),
  status: text("status").notNull().default("reserved"), // 'reserved' | 'confirmed' | 'released'
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const cartsTable = pgTable("carts", {
  id: serial("id").primaryKey(),
  guestToken: text("guest_token").unique(),
  userId: text("user_id").unique(),
  promoCode: text("promo_code"),
  currency: text("currency").notNull().default("EUR"),
  countryCode: text("country_code"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const cartItemsTable = pgTable(
  "cart_items",
  {
    id: serial("id").primaryKey(),
    cartId: integer("cart_id")
      .notNull()
      .references(() => cartsTable.id, { onDelete: "cascade" }),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariantsTable.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
  },
  (table) => [uniqueIndex("cart_items_cart_variant_idx").on(table.cartId, table.variantId)],
);
