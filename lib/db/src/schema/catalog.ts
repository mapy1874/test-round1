import { pgTable, serial, text, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";

export const categoriesTable = pgTable("categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const productsTable = pgTable("products", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  materials: text("materials"),
  dimensions: text("dimensions"),
  careInstructions: text("care_instructions"),
  categoryId: integer("category_id")
    .notNull()
    .references(() => categoriesTable.id),
  images: jsonb("images").$type<string[]>().notNull().default([]),
  active: boolean("active").notNull().default(true),
  featured: boolean("featured").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const productVariantsTable = pgTable("product_variants", {
  id: serial("id").primaryKey(),
  productId: integer("product_id")
    .notNull()
    .references(() => productsTable.id, { onDelete: "cascade" }),
  sku: text("sku").notNull().unique(),
  name: text("name").notNull(),
  size: text("size"),
  color: text("color"),
  colorHex: text("color_hex"),
  priceEurCents: integer("price_eur_cents").notNull(),
  priceChfCents: integer("price_chf_cents").notNull(),
  stockCount: integer("stock_count").notNull().default(0),
  reservedCount: integer("reserved_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type CategoryRecord = typeof categoriesTable.$inferSelect;
export type ProductRecord = typeof productsTable.$inferSelect;
export type ProductVariantRecord = typeof productVariantsTable.$inferSelect;
