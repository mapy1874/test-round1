import { Router, type IRouter } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  cartsTable,
  cartItemsTable,
  productVariantsTable,
  promoCodesTable,
  promoRedemptionsTable,
} from "@workspace/db";
import {
  GetCartQueryParams,
  AddCartItemBody,
  UpdateCartItemParams,
  UpdateCartItemBody,
  RemoveCartItemParams,
  ApplyPromoCodeBody,
} from "@workspace/api-zod";
import { optionalAuth, requireAuth } from "../middlewares/auth";
import { getOrCreateCart, buildCartSummary } from "../lib/cart-helpers";
import {
  GUEST_CART_COOKIE,
  verifySignedToken,
  promoRateLimiter,
} from "../lib/security";
import {
  type Currency,
  validateAndCalculatePromoDiscount,
} from "../lib/pricing";

const router: IRouter = Router();

router.get("/cart", optionalAuth, async (req, res) => {
  const parsed = GetCartQueryParams.safeParse(req.query);
  const currency: Currency = parsed.success && parsed.data.currency ? parsed.data.currency : "EUR";
  const countryCode = parsed.success ? parsed.data.countryCode : undefined;

  const cart = await getOrCreateCart(req, res);
  const summary = await buildCartSummary({
    cartId: cart.id,
    currency,
    countryCode,
    customerKey: req.authUser?.id ?? null,
  });
  res.json(summary);
});

router.post("/cart/items", optionalAuth, async (req, res) => {
  const parsed = AddCartItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid cart item input." });
    return;
  }
  const { variantId, quantity } = parsed.data;
  const [variant] = await db
    .select()
    .from(productVariantsTable)
    .where(eq(productVariantsTable.id, variantId));

  if (!variant) {
    res.status(404).json({ error: "Product variant not found." });
    return;
  }

  const cart = await getOrCreateCart(req, res);

  const [existing] = await db
    .select()
    .from(cartItemsTable)
    .where(
      and(
        eq(cartItemsTable.cartId, cart.id),
        eq(cartItemsTable.variantId, variantId),
      ),
    );

  if (existing) {
    const newQty = Math.min(50, existing.quantity + quantity);
    await db
      .update(cartItemsTable)
      .set({ quantity: newQty })
      .where(eq(cartItemsTable.id, existing.id));
  } else {
    await db.insert(cartItemsTable).values({
      cartId: cart.id,
      variantId,
      quantity,
    });
  }

  const currency: Currency = (req.query.currency === "CHF" ? "CHF" : cart.currency === "CHF" ? "CHF" : "EUR");
  const summary = await buildCartSummary({
    cartId: cart.id,
    currency,
    customerKey: req.authUser?.id ?? null,
  });
  res.json(summary);
});

router.patch("/cart/items/:variantId", optionalAuth, async (req, res) => {
  const paramsParsed = UpdateCartItemParams.safeParse(req.params);
  const bodyParsed = UpdateCartItemBody.safeParse(req.body);
  if (!paramsParsed.success || !bodyParsed.success) {
    res.status(400).json({ error: "Invalid cart update input." });
    return;
  }
  const { variantId } = paramsParsed.data;
  const { quantity } = bodyParsed.data;

  const cart = await getOrCreateCart(req, res);

  if (quantity === 0) {
    await db
      .delete(cartItemsTable)
      .where(
        and(
          eq(cartItemsTable.cartId, cart.id),
          eq(cartItemsTable.variantId, variantId),
        ),
      );
  } else {
    await db
      .update(cartItemsTable)
      .set({ quantity })
      .where(
        and(
          eq(cartItemsTable.cartId, cart.id),
          eq(cartItemsTable.variantId, variantId),
        ),
      );
  }

  const currency: Currency = req.query.currency === "CHF" ? "CHF" : "EUR";
  const summary = await buildCartSummary({
    cartId: cart.id,
    currency,
    customerKey: req.authUser?.id ?? null,
  });
  res.json(summary);
});

router.delete("/cart/items/:variantId", optionalAuth, async (req, res) => {
  const paramsParsed = RemoveCartItemParams.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: "Invalid variant ID." });
    return;
  }

  const cart = await getOrCreateCart(req, res);
  await db
    .delete(cartItemsTable)
    .where(
      and(
        eq(cartItemsTable.cartId, cart.id),
        eq(cartItemsTable.variantId, paramsParsed.data.variantId),
      ),
    );

  const currency: Currency = req.query.currency === "CHF" ? "CHF" : "EUR";
  const summary = await buildCartSummary({
    cartId: cart.id,
    currency,
    customerKey: req.authUser?.id ?? null,
  });
  res.json(summary);
});

router.post("/cart/merge", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const guestToken = verifySignedToken(req.cookies?.[GUEST_CART_COOKIE]);

  const userCart = await getOrCreateCart(req, res);

  if (guestToken) {
    const [guestCart] = await db
      .select()
      .from(cartsTable)
      .where(eq(cartsTable.guestToken, guestToken));

    if (guestCart && guestCart.id !== userCart.id) {
      const guestItems = await db
        .select()
        .from(cartItemsTable)
        .where(eq(cartItemsTable.cartId, guestCart.id));

      for (const item of guestItems) {
        const [existing] = await db
          .select()
          .from(cartItemsTable)
          .where(
            and(
              eq(cartItemsTable.cartId, userCart.id),
              eq(cartItemsTable.variantId, item.variantId),
            ),
          );
        if (existing) {
          await db
            .update(cartItemsTable)
            .set({ quantity: Math.min(50, existing.quantity + item.quantity) })
            .where(eq(cartItemsTable.id, existing.id));
        } else {
          await db.insert(cartItemsTable).values({
            cartId: userCart.id,
            variantId: item.variantId,
            quantity: item.quantity,
          });
        }
      }

      if (guestCart.promoCode && !userCart.promoCode) {
        await db
          .update(cartsTable)
          .set({ promoCode: guestCart.promoCode, updatedAt: new Date() })
          .where(eq(cartsTable.id, userCart.id));
      }

      await db.delete(cartsTable).where(eq(cartsTable.id, guestCart.id));
    }
    res.clearCookie(GUEST_CART_COOKIE, { path: "/" });
  }

  const summary = await buildCartSummary({
    cartId: userCart.id,
    currency: (userCart.currency as Currency) ?? "EUR",
    customerKey: userId,
  });
  res.json(summary);
});

router.post("/cart/promo", promoRateLimiter, optionalAuth, async (req, res) => {
  const parsed = ApplyPromoCodeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please enter a valid promo code." });
    return;
  }

  const code = parsed.data.code.trim().toUpperCase();
  const currency: Currency = parsed.data.currency ?? "EUR";
  const cart = await getOrCreateCart(req, res);

  const summaryBefore = await buildCartSummary({
    cartId: cart.id,
    currency,
    customerKey: req.authUser?.id ?? parsed.data.email?.toLowerCase() ?? null,
  });

  if (summaryBefore.subtotalCents === 0) {
    res.status(400).json({ error: "Add items to your cart before applying a promo code." });
    return;
  }

  const [promo] = await db
    .select()
    .from(promoCodesTable)
    .where(eq(promoCodesTable.code, code));

  if (!promo) {
    res.status(400).json({ error: "Promo code not recognized." });
    return;
  }

  const customerKey = req.authUser?.id ?? parsed.data.email?.trim().toLowerCase() ?? null;
  let customerPriorUses = 0;
  if (customerKey) {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(promoRedemptionsTable)
      .where(
        and(
          eq(promoRedemptionsTable.promoCodeId, promo.id),
          eq(promoRedemptionsTable.customerKey, customerKey),
          inArray(promoRedemptionsTable.status, ["reserved", "confirmed"]),
        ),
      );
    customerPriorUses = count;
  }

  const evaluation = validateAndCalculatePromoDiscount({
    promo,
    subtotalCents: summaryBefore.subtotalCents,
    currency,
    customerPriorUses,
  });

  if (!evaluation.valid) {
    res.status(400).json({ error: evaluation.reason });
    return;
  }

  await db
    .update(cartsTable)
    .set({ promoCode: promo.code, updatedAt: new Date() })
    .where(eq(cartsTable.id, cart.id));

  const updated = await buildCartSummary({
    cartId: cart.id,
    currency,
    customerKey,
  });
  res.json(updated);
});

router.delete("/cart/promo", optionalAuth, async (req, res) => {
  const cart = await getOrCreateCart(req, res);
  await db
    .update(cartsTable)
    .set({ promoCode: null, updatedAt: new Date() })
    .where(eq(cartsTable.id, cart.id));

  const currency: Currency = req.query.currency === "CHF" ? "CHF" : "EUR";
  const summary = await buildCartSummary({
    cartId: cart.id,
    currency,
    customerKey: req.authUser?.id ?? null,
  });
  res.json(summary);
});

export default router;
