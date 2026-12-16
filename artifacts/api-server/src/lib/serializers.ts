import { eq, inArray } from "drizzle-orm";
import {
  db,
  productsTable,
  productVariantsTable,
  categoriesTable,
  ordersTable,
  orderItemsTable,
} from "@workspace/db";

export function serializeVariant(v: typeof productVariantsTable.$inferSelect) {
  return {
    id: v.id,
    productId: v.productId,
    sku: v.sku,
    name: v.name,
    size: v.size,
    color: v.color,
    colorHex: v.colorHex,
    priceEurCents: v.priceEurCents,
    priceChfCents: v.priceChfCents,
    stockCount: v.stockCount,
    reservedCount: v.reservedCount,
    availableStock: Math.max(0, v.stockCount - v.reservedCount),
  };
}

export async function hydrateProducts(productRows: (typeof productsTable.$inferSelect)[]) {
  if (productRows.length === 0) return [];
  const productIds = productRows.map((p) => p.id);
  const categoryIds = [...new Set(productRows.map((p) => p.categoryId))];

  const [variants, categories] = await Promise.all([
    db
      .select()
      .from(productVariantsTable)
      .where(inArray(productVariantsTable.productId, productIds)),
    db
      .select()
      .from(categoriesTable)
      .where(inArray(categoriesTable.id, categoryIds)),
  ]);

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const varMap = new Map<number, (typeof productVariantsTable.$inferSelect)[]>();
  for (const v of variants) {
    const arr = varMap.get(v.productId) ?? [];
    arr.push(v);
    varMap.set(v.productId, arr);
  }

  return productRows.map((p) => {
    const cat = catMap.get(p.categoryId);
    const pVariants = (varMap.get(p.id) ?? []).sort((a, b) => a.id - b.id);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description,
      materials: p.materials,
      dimensions: p.dimensions,
      careInstructions: p.careInstructions,
      categoryId: p.categoryId,
      categoryName: cat?.name ?? "Homeware",
      categorySlug: cat?.slug ?? "homeware",
      images: p.images ?? [],
      active: p.active,
      featured: p.featured,
      variants: pVariants.map(serializeVariant),
    };
  });
}

export async function hydrateOrders(orderRows: (typeof ordersTable.$inferSelect)[]) {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);
  const allItems = await db
    .select()
    .from(orderItemsTable)
    .where(inArray(orderItemsTable.orderId, orderIds));

  const itemMap = new Map<number, (typeof orderItemsTable.$inferSelect)[]>();
  for (const item of allItems) {
    const arr = itemMap.get(item.orderId) ?? [];
    arr.push(item);
    itemMap.set(item.orderId, arr);
  }

  return orderRows.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status as "pending" | "paid" | "shipped" | "delivered" | "cancelled" | "refunded",
    currency: o.currency as "EUR" | "CHF",
    email: o.anonymizedAt ? null : o.guestEmail,
    subtotalCents: o.subtotalCents,
    discountCents: o.discountCents,
    shippingCents: o.shippingCents,
    taxCents: o.taxCents,
    totalCents: o.totalCents,
    refundedCents: o.refundedCents,
    promoCode: o.promoCode,
    shippingFullName: o.anonymizedAt ? null : o.shippingFullName,
    shippingLine1: o.anonymizedAt ? null : o.shippingLine1,
    shippingLine2: o.anonymizedAt ? null : o.shippingLine2,
    shippingPostalCode: o.anonymizedAt ? null : o.shippingPostalCode,
    shippingCity: o.shippingCity,
    shippingCountryCode: o.shippingCountryCode,
    trackingNumber: o.trackingNumber,
    trackingCarrier: o.trackingCarrier,
    stripeSessionId: o.stripeSessionId,
    items: (itemMap.get(o.id) ?? []).map((it) => ({
      id: it.id,
      variantId: it.variantId,
      sku: it.sku,
      productName: it.productName,
      variantName: it.variantName,
      quantity: it.quantity,
      unitPriceCents: it.unitPriceCents,
      lineTotalCents: it.lineTotalCents,
    })),
    createdAt: o.createdAt.toISOString(),
    paidAt: o.paidAt ? o.paidAt.toISOString() : null,
    shippedAt: o.shippedAt ? o.shippedAt.toISOString() : null,
  }));
}

export async function getHydratedOrderById(orderId: number) {
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
  if (!order) return null;
  const [hydrated] = await hydrateOrders([order]);
  return hydrated;
}
