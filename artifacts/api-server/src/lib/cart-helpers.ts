import crypto from "node:crypto";
import type { Request, Response } from "express";
import { eq, and, inArray, sql } from "drizzle-orm";
import {
  db,
  cartsTable,
  cartItemsTable,
  productVariantsTable,
  productsTable,
  promoCodesTable,
  promoRedemptionsTable,
  shippingRatesTable,
} from "@workspace/db";
import {
  type Currency,
  getVariantUnitPriceCents,
  validateAndCalculatePromoDiscount,
  calculateShippingCents,
  calculateIncludedVatCents,
} from "./pricing";
import { GUEST_CART_COOKIE, baseCookieOptions, signToken, verifySignedToken } from "./security";

export function getOrCreateGuestToken(req: Request, res: Response): string {
  const existing = verifySignedToken(req.cookies?.[GUEST_CART_COOKIE]);
  if (existing) return existing;
  const fresh = crypto.randomBytes(18).toString("base64url");
  res.cookie(GUEST_CART_COOKIE, signToken(fresh), {
    ...baseCookieOptions("lax"),
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  });
  return fresh;
}

export async function getOrCreateCart(req: Request, res: Response) {
  const userId = req.authUser?.id ?? null;

  if (userId) {
    const [existing] = await db
      .select()
      .from(cartsTable)
      .where(eq(cartsTable.userId, userId));
    if (existing) return existing;

    const [created] = await db
      .insert(cartsTable)
      .values({ userId, currency: "EUR" })
      .returning();
    return created;
  }

  const guestToken = getOrCreateGuestToken(req, res);
  const [existing] = await db
    .select()
    .from(cartsTable)
    .where(eq(cartsTable.guestToken, guestToken));
  if (existing) return existing;

  const [created] = await db
    .insert(cartsTable)
    .values({ guestToken, currency: "EUR" })
    .returning();
  return created;
}

export async function buildCartSummary(params: {
  cartId: number;
  currency: Currency;
  countryCode?: string | null;
  customerKey?: string | null;
}) {
  const [cart] = await db
    .select()
    .from(cartsTable)
    .where(eq(cartsTable.id, params.cartId));

  const rows = await db
    .select({
      cartItem: cartItemsTable,
      variant: productVariantsTable,
      product: productsTable,
    })
    .from(cartItemsTable)
    .innerJoin(productVariantsTable, eq(cartItemsTable.variantId, productVariantsTable.id))
    .innerJoin(productsTable, eq(productVariantsTable.productId, productsTable.id))
    .where(eq(cartItemsTable.cartId, params.cartId));

  let subtotalCents = 0;
  let itemCount = 0;
  let hasStockIssues = false;

  const items = rows.map(({ cartItem, variant, product }) => {
    const availableStock = Math.max(0, variant.stockCount - variant.reservedCount);
    const outOfStock = availableStock === 0 || !product.active;
    const insufficientStock = !outOfStock && cartItem.quantity > availableStock;
    if (outOfStock || insufficientStock) {
      hasStockIssues = true;
    }

    const unitPriceCents = getVariantUnitPriceCents(variant, params.currency);
    const lineTotalCents = unitPriceCents * cartItem.quantity;
    subtotalCents += lineTotalCents;
    itemCount += cartItem.quantity;

    return {
      variantId: variant.id,
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      variantName: variant.name,
      size: variant.size,
      color: variant.color,
      sku: variant.sku,
      image: product.images[0] ?? null,
      quantity: cartItem.quantity,
      unitPriceCents,
      lineTotalCents,
      availableStock,
      outOfStock,
      insufficientStock,
    };
  });

  // Evaluate promo code if present on cart
  let discountCents = 0;
  let activePromoCode: string | null = cart?.promoCode ?? null;

  if (activePromoCode && subtotalCents > 0) {
    const [promo] = await db
      .select()
      .from(promoCodesTable)
      .where(eq(promoCodesTable.code, activePromoCode));

    if (promo) {
      let customerPriorUses = 0;
      if (params.customerKey) {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(promoRedemptionsTable)
          .where(
            and(
              eq(promoRedemptionsTable.promoCodeId, promo.id),
              eq(promoRedemptionsTable.customerKey, params.customerKey),
              inArray(promoRedemptionsTable.status, ["reserved", "confirmed"]),
            ),
          );
        customerPriorUses = count;
      }

      const check = validateAndCalculatePromoDiscount({
        promo,
        subtotalCents,
        currency: params.currency,
        customerPriorUses,
      });

      if (check.valid) {
        discountCents = check.discountCents;
      } else {
        activePromoCode = null;
      }
    } else {
      activePromoCode = null;
    }
  }

  const countryCode = (params.countryCode ?? cart?.countryCode ?? (params.currency === "CHF" ? "CH" : "DE")).toUpperCase();
  const [shippingRate] = await db
    .select()
    .from(shippingRatesTable)
    .where(and(eq(shippingRatesTable.countryCode, countryCode), eq(shippingRatesTable.active, true)));

  const discountedSubtotal = Math.max(0, subtotalCents - discountCents);
  const shippingCents = calculateShippingCents({
    rate: shippingRate ?? null,
    discountedSubtotalCents: discountedSubtotal,
    currency: params.currency,
  });

  const totalCents = discountedSubtotal + shippingCents;
  const vatRate = shippingRate?.vatRatePercent ?? (params.currency === "CHF" ? 8.1 : 19);
  const includedVatCents = calculateIncludedVatCents(totalCents, vatRate);

  return {
    currency: params.currency,
    countryCode: shippingRate ? shippingRate.countryCode : null,
    items,
    itemCount,
    subtotalCents,
    promoCode: activePromoCode,
    discountCents,
    shippingCents,
    includedVatCents,
    totalCents,
    hasStockIssues,
  };
}
