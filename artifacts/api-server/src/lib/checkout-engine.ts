import crypto from "node:crypto";
import { and, eq, lt, sql, inArray } from "drizzle-orm";
import {
  db,
  ordersTable,
  orderItemsTable,
  productVariantsTable,
  productsTable,
  stockReservationsTable,
  promoCodesTable,
  promoRedemptionsTable,
  shippingRatesTable,
  cartItemsTable,
  cartsTable,
  webhookEventsTable,
} from "@workspace/db";
import {
  type Currency,
  getVariantUnitPriceCents,
  validateAndCalculatePromoDiscount,
  calculateShippingCents,
  calculateIncludedVatCents,
} from "./pricing";
import { sendOrderEmail } from "./email";
import { logger } from "./logger";

const RESERVATION_TTL_MINUTES = 30;

export async function releaseExpiredReservations(): Promise<number> {
  const now = new Date();
  const expiredOrders = await db
    .select({ id: ordersTable.id })
    .from(ordersTable)
    .where(
      and(
        eq(ordersTable.status, "pending"),
        lt(ordersTable.reservationExpiresAt, now),
      ),
    );

  for (const ord of expiredOrders) {
    await releaseOrderReservation(ord.id, "cancelled");
  }
  return expiredOrders.length;
}

export interface ReserveCheckoutInput {
  cartId: number | null;
  items: { variantId: number; quantity: number }[];
  currency: Currency;
  email: string;
  userId: string | null;
  promoCode: string | null;
  shippingAddress: {
    fullName: string;
    line1: string;
    line2?: string | null;
    postalCode: string;
    city: string;
    countryCode: string;
  };
}

export class CheckoutError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, code = "CHECKOUT_ERROR", statusCode = 400) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

export async function reserveStockAndCreateOrder(input: ReserveCheckoutInput) {
  // Release any expired reservations first so stale holds don't block buyers
  await releaseExpiredReservations();

  if (!input.items.length) {
    throw new CheckoutError("Your cart is empty.", "EMPTY_CART", 400);
  }

  const normalizedCountry = input.shippingAddress.countryCode.toUpperCase();
  const normalizedEmail = input.email.trim().toLowerCase();
  const customerKey = input.userId ?? normalizedEmail;
  const reservationExpiresAt = new Date(Date.now() + RESERVATION_TTL_MINUTES * 60 * 1000);
  const orderNumber = `NG-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const sessionId = `cs_test_${crypto.randomBytes(12).toString("hex")}`;

  return await db.transaction(async (tx) => {
    // 1. Validate shipping country is supported & active
    const [shippingRate] = await tx
      .select()
      .from(shippingRatesTable)
      .where(
        and(
          eq(shippingRatesTable.countryCode, normalizedCountry),
          eq(shippingRatesTable.active, true),
        ),
      );
    if (!shippingRate) {
      throw new CheckoutError(
        `We currently do not ship to ${normalizedCountry}. Please select a supported EU country or Switzerland.`,
        "UNSUPPORTED_COUNTRY",
        400,
      );
    }

    // 2. Sort variant IDs to prevent deadlocks under concurrent checkouts
    const sortedItems = [...input.items].sort((a, b) => a.variantId - b.variantId);
    const variantIds = sortedItems.map((i) => i.variantId);

    const variantRows = await tx
      .select({
        variant: productVariantsTable,
        productName: productsTable.name,
        productActive: productsTable.active,
      })
      .from(productVariantsTable)
      .innerJoin(productsTable, eq(productVariantsTable.productId, productsTable.id))
      .where(inArray(productVariantsTable.id, variantIds));

    const variantMap = new Map(variantRows.map((r) => [r.variant.id, r]));

    let subtotalCents = 0;
    const orderItemsToInsert: {
      variantId: number;
      sku: string;
      productName: string;
      variantName: string;
      quantity: number;
      unitPriceCents: number;
      lineTotalCents: number;
    }[] = [];

    // 3. Atomically reserve stock for each variant — conditional UPDATE prevents overselling the last unit
    for (const reqItem of sortedItems) {
      if (!Number.isInteger(reqItem.quantity) || reqItem.quantity <= 0) {
        throw new CheckoutError("Invalid item quantity.", "INVALID_QUANTITY", 400);
      }
      const found = variantMap.get(reqItem.variantId);
      if (!found || !found.productActive) {
        throw new CheckoutError("One or more items are no longer available.", "ITEM_UNAVAILABLE", 400);
      }

      const updated = await tx
        .update(productVariantsTable)
        .set({
          reservedCount: sql`${productVariantsTable.reservedCount} + ${reqItem.quantity}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(productVariantsTable.id, reqItem.variantId),
            sql`(${productVariantsTable.stockCount} - ${productVariantsTable.reservedCount}) >= ${reqItem.quantity}`,
          ),
        )
        .returning({ id: productVariantsTable.id });

      if (updated.length === 0) {
        throw new CheckoutError(
          `Insufficient stock for ${found.productName} (${found.variant.name}).`,
          "OUT_OF_STOCK",
          409,
        );
      }

      const unitPriceCents = getVariantUnitPriceCents(found.variant, input.currency);
      const lineTotalCents = unitPriceCents * reqItem.quantity;
      subtotalCents += lineTotalCents;

      orderItemsToInsert.push({
        variantId: found.variant.id,
        sku: found.variant.sku,
        productName: found.productName,
        variantName: found.variant.name,
        quantity: reqItem.quantity,
        unitPriceCents,
        lineTotalCents,
      });
    }

    // 4. Atomically validate & reserve promo code if provided
    let discountCents = 0;
    let appliedPromoId: number | null = null;
    let appliedPromoCode: string | null = null;

    if (input.promoCode && input.promoCode.trim().length > 0) {
      const normalizedCode = input.promoCode.trim().toUpperCase();
      const [promo] = await tx
        .select()
        .from(promoCodesTable)
        .where(eq(promoCodesTable.code, normalizedCode));

      if (!promo) {
        throw new CheckoutError("Promo code not found.", "INVALID_PROMO", 400);
      }

      const priorUsesResult = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(promoRedemptionsTable)
        .where(
          and(
            eq(promoRedemptionsTable.promoCodeId, promo.id),
            eq(promoRedemptionsTable.customerKey, customerKey),
            inArray(promoRedemptionsTable.status, ["reserved", "confirmed"]),
          ),
        );
      const customerPriorUses = priorUsesResult[0]?.count ?? 0;

      const evalResult = validateAndCalculatePromoDiscount({
        promo,
        subtotalCents,
        currency: input.currency,
        customerPriorUses,
      });

      if (!evalResult.valid) {
        throw new CheckoutError(evalResult.reason, "INVALID_PROMO", 400);
      }

      // Atomic total-limit guard on promo_codes
      const promoReserved = await tx
        .update(promoCodesTable)
        .set({
          reservedCount: sql`${promoCodesTable.reservedCount} + 1`,
        })
        .where(
          and(
            eq(promoCodesTable.id, promo.id),
            promo.maxUsesTotal !== null
              ? sql`(${promoCodesTable.usedCount} + ${promoCodesTable.reservedCount}) < ${promo.maxUsesTotal}`
              : sql`true`,
          ),
        )
        .returning({ id: promoCodesTable.id });

      if (promoReserved.length === 0) {
        throw new CheckoutError("This promo code has reached its usage limit.", "PROMO_LIMIT_REACHED", 409);
      }

      discountCents = evalResult.discountCents;
      appliedPromoId = promo.id;
      appliedPromoCode = promo.code;
    }

    // 5. Server-calculated shipping and VAT-inclusive total
    const discountedSubtotalCents = Math.max(0, subtotalCents - discountCents);
    const shippingCents = calculateShippingCents({
      rate: shippingRate,
      discountedSubtotalCents,
      currency: input.currency,
    });
    const totalCents = discountedSubtotalCents + shippingCents;
    const taxCents = calculateIncludedVatCents(totalCents, shippingRate.vatRatePercent);

    // 6. Insert pending order, order items, stock reservations, and promo redemption
    const [order] = await tx
      .insert(ordersTable)
      .values({
        orderNumber,
        userId: input.userId,
        guestEmail: normalizedEmail,
        status: "pending",
        currency: input.currency,
        subtotalCents,
        discountCents,
        shippingCents,
        taxCents,
        totalCents,
        promoCode: appliedPromoCode,
        promoCodeId: appliedPromoId,
        shippingFullName: input.shippingAddress.fullName,
        shippingLine1: input.shippingAddress.line1,
        shippingLine2: input.shippingAddress.line2 ?? null,
        shippingPostalCode: input.shippingAddress.postalCode,
        shippingCity: input.shippingAddress.city,
        shippingCountryCode: normalizedCountry,
        stripeSessionId: sessionId,
        cartId: input.cartId,
        reservationExpiresAt,
      })
      .returning();

    await tx.insert(orderItemsTable).values(
      orderItemsToInsert.map((item) => ({
        orderId: order.id,
        ...item,
      })),
    );

    await tx.insert(stockReservationsTable).values(
      orderItemsToInsert.map((item) => ({
        orderId: order.id,
        variantId: item.variantId,
        quantity: item.quantity,
        status: "active",
        expiresAt: reservationExpiresAt,
      })),
    );

    if (appliedPromoId) {
      await tx.insert(promoRedemptionsTable).values({
        promoCodeId: appliedPromoId,
        orderId: order.id,
        customerKey,
        status: "reserved",
      });
    }

    return { order, items: orderItemsToInsert, shippingRate };
  });
}

/**
 * Idempotently transitions a pending order to paid upon verified webhook event.
 * Duplicate event IDs are safely ignored.
 */
export async function markOrderPaidIdempotently(params: {
  stripeEventId: string;
  eventType: string;
  orderId: number;
  stripePaymentIntentId?: string | null;
  taxCentsOverride?: number | null;
}): Promise<{ alreadyProcessed: boolean; orderId: number }> {
  const result = await db.transaction(async (tx) => {
    // 1. Idempotency barrier on stripeEventId
    const insertedEvent = await tx
      .insert(webhookEventsTable)
      .values({
        stripeEventId: params.stripeEventId,
        eventType: params.eventType,
      })
      .onConflictDoNothing({ target: webhookEventsTable.stripeEventId })
      .returning({ id: webhookEventsTable.id });

    if (insertedEvent.length === 0) {
      return { alreadyProcessed: true, order: null };
    }

    const [order] = await tx
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, params.orderId));

    if (!order || order.status === "paid" || order.status === "shipped" || order.status === "delivered") {
      return { alreadyProcessed: true, order };
    }

    // 2. Commit active stock reservations (deduct both stockCount and reservedCount)
    const activeReservations = await tx
      .select()
      .from(stockReservationsTable)
      .where(
        and(
          eq(stockReservationsTable.orderId, order.id),
          eq(stockReservationsTable.status, "active"),
        ),
      );

    for (const res of activeReservations) {
      await tx
        .update(productVariantsTable)
        .set({
          stockCount: sql`GREATEST(0, ${productVariantsTable.stockCount} - ${res.quantity})`,
          reservedCount: sql`GREATEST(0, ${productVariantsTable.reservedCount} - ${res.quantity})`,
          updatedAt: new Date(),
        })
        .where(eq(productVariantsTable.id, res.variantId));

      await tx
        .update(stockReservationsTable)
        .set({ status: "committed" })
        .where(eq(stockReservationsTable.id, res.id));
    }

    // 3. Confirm promo code redemption
    if (order.promoCodeId) {
      const updatedRedemptions = await tx
        .update(promoRedemptionsTable)
        .set({ status: "confirmed" })
        .where(
          and(
            eq(promoRedemptionsTable.orderId, order.id),
            eq(promoRedemptionsTable.status, "reserved"),
          ),
        )
        .returning({ id: promoRedemptionsTable.id });

      if (updatedRedemptions.length > 0) {
        await tx
          .update(promoCodesTable)
          .set({
            usedCount: sql`${promoCodesTable.usedCount} + 1`,
            reservedCount: sql`GREATEST(0, ${promoCodesTable.reservedCount} - 1)`,
          })
          .where(eq(promoCodesTable.id, order.promoCodeId));
      }
    }

    // 4. Mark order paid
    const [updatedOrder] = await tx
      .update(ordersTable)
      .set({
        status: "paid",
        paidAt: new Date(),
        updatedAt: new Date(),
        stripePaymentIntentId: params.stripePaymentIntentId ?? order.stripePaymentIntentId,
        taxCents: params.taxCentsOverride ?? order.taxCents,
      })
      .where(eq(ordersTable.id, order.id))
      .returning();

    // 5. Clear cart ONLY after payment succeeds (failed payments never lose the cart)
    if (order.cartId) {
      await tx.delete(cartItemsTable).where(eq(cartItemsTable.cartId, order.cartId));
      await tx
        .update(cartsTable)
        .set({ promoCode: null, updatedAt: new Date() })
        .where(eq(cartsTable.id, order.cartId));
    }

    return { alreadyProcessed: false, order: updatedOrder };
  });

  if (!result.alreadyProcessed && result.order) {
    await sendOrderEmail({
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      recipientEmail: result.order.guestEmail,
      type: "confirmation",
      currency: result.order.currency,
      totalCents: result.order.totalCents,
    });
    logger.info({ orderId: result.order.id, orderNumber: result.order.orderNumber }, "Order marked paid via verified event");
  }

  return { alreadyProcessed: result.alreadyProcessed, orderId: params.orderId };
}

/**
 * Releases stock & promo reservations when payment fails, is cancelled, or expires.
 * Does NOT clear the customer's cart.
 */
export async function releaseOrderReservation(orderId: number, finalStatus: "cancelled" = "cancelled") {
  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, orderId));

    if (!order || order.status !== "pending") return;

    const activeReservations = await tx
      .select()
      .from(stockReservationsTable)
      .where(
        and(
          eq(stockReservationsTable.orderId, order.id),
          eq(stockReservationsTable.status, "active"),
        ),
      );

    for (const res of activeReservations) {
      await tx
        .update(productVariantsTable)
        .set({
          reservedCount: sql`GREATEST(0, ${productVariantsTable.reservedCount} - ${res.quantity})`,
          updatedAt: new Date(),
        })
        .where(eq(productVariantsTable.id, res.variantId));

      await tx
        .update(stockReservationsTable)
        .set({ status: "released" })
        .where(eq(stockReservationsTable.id, res.id));
    }

    if (order.promoCodeId) {
      const released = await tx
        .update(promoRedemptionsTable)
        .set({ status: "released" })
        .where(
          and(
            eq(promoRedemptionsTable.orderId, order.id),
            eq(promoRedemptionsTable.status, "reserved"),
          ),
        )
        .returning({ id: promoRedemptionsTable.id });

      if (released.length > 0) {
        await tx
          .update(promoCodesTable)
          .set({
            reservedCount: sql`GREATEST(0, ${promoCodesTable.reservedCount} - 1)`,
          })
          .where(eq(promoCodesTable.id, order.promoCodeId));
      }
    }

    await tx
      .update(ordersTable)
      .set({ status: finalStatus, updatedAt: new Date() })
      .where(eq(ordersTable.id, order.id));
  });
}
