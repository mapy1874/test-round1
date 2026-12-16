import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, cartItemsTable, ordersTable } from "@workspace/db";
import {
  CreateCheckoutSessionBody,
  CompleteTestCheckoutBody,
  GetOrderBySessionParams,
} from "@workspace/api-zod";
import { optionalAuth } from "../middlewares/auth";
import { getOrCreateCart } from "../lib/cart-helpers";
import {
  reserveStockAndCreateOrder,
  markOrderPaidIdempotently,
  releaseOrderReservation,
  CheckoutError,
} from "../lib/checkout-engine";
import { isStripeConfigured, getStripeClient } from "../lib/stripe";
import { getHydratedOrderById, hydrateOrders } from "../lib/serializers";
import { checkoutRateLimiter } from "../lib/security";

const router: IRouter = Router();

router.post("/checkout/session", checkoutRateLimiter, optionalAuth, async (req, res) => {
  const parsed = CreateCheckoutSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please complete all required checkout fields." });
    return;
  }
  const { currency, email, shippingAddress, promoCode, termsAccepted } = parsed.data;

  if (!termsAccepted) {
    res.status(400).json({ error: "You must accept the terms and 14-day withdrawal notice before ordering." });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "Please provide a valid email address." });
    return;
  }

  const cart = await getOrCreateCart(req, res);
  const cartItems = await db
    .select()
    .from(cartItemsTable)
    .where(eq(cartItemsTable.cartId, cart.id));

  if (cartItems.length === 0) {
    res.status(400).json({ error: "Your cart is empty." });
    return;
  }

  try {
    const { order, items } = await reserveStockAndCreateOrder({
      cartId: cart.id,
      items: cartItems.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      currency,
      email,
      userId: req.authUser?.id ?? null,
      promoCode: promoCode ?? cart.promoCode ?? null,
      shippingAddress,
    });

    const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
    const proto = req.headers["x-forwarded-proto"] || (process.env.NODE_ENV === "production" ? "https" : "http");
    const origin = `${proto}://${Array.isArray(host) ? host[0] : host.split(",")[0].trim()}`;

    if (isStripeConfigured()) {
      const stripe = getStripeClient();
      const lineItems = items.map((item) => ({
        price_data: {
          currency: currency.toLowerCase(),
          unit_amount: item.unitPriceCents,
          tax_behavior: "inclusive" as const,
          product_data: {
            name: `${item.productName} — ${item.variantName}`,
            metadata: { sku: item.sku },
          },
        },
        quantity: item.quantity,
      }));

      if (order.shippingCents > 0) {
        lineItems.push({
          price_data: {
            currency: currency.toLowerCase(),
            unit_amount: order.shippingCents,
            tax_behavior: "inclusive" as const,
            product_data: {
              name: `Shipping (${order.shippingCountryCode})`,
              metadata: { sku: "SHIPPING" },
            },
          },
          quantity: 1,
        });
      }

      const stripeSession = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: email,
        line_items: lineItems,
        automatic_tax: { enabled: true },
        metadata: {
          orderId: String(order.id),
          orderNumber: order.orderNumber,
        },
        success_url: `${origin}/order-confirmation?sessionId={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/cart?cancelled=1`,
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      });

      await db
        .update(ordersTable)
        .set({ stripeSessionId: stripeSession.id, updatedAt: new Date() })
        .where(eq(ordersTable.id, order.id));

      res.json({
        orderId: order.id,
        orderNumber: order.orderNumber,
        checkoutUrl: stripeSession.url!,
        sessionId: stripeSession.id,
        mode: "stripe",
        totalCents: order.totalCents,
        currency: order.currency,
      });
    return;
    }

    // Local test-mode hosted checkout when Stripe keys are not yet connected
    const checkoutUrl = `/checkout/hosted?orderId=${order.id}&sessionId=${encodeURIComponent(order.stripeSessionId!)}&total=${order.totalCents}&currency=${order.currency}`;

    res.json({
      orderId: order.id,
      orderNumber: order.orderNumber,
      checkoutUrl,
      sessionId: order.stripeSessionId!,
      mode: "test_hosted",
      totalCents: order.totalCents,
      currency: order.currency,
    });
    return;
  } catch (err) {
    if (err instanceof CheckoutError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
    }
    req.log.error({ err }, "Checkout session creation failed");
    res.status(500).json({ error: "Unable to start checkout. Please try again." });
    return;
  }
});

router.post("/checkout/test-complete", async (req, res) => {
  if (isStripeConfigured()) {
    res.status(403).json({ error: "Test checkout completion is disabled when live Stripe is configured." });
    return;
  }
  const parsed = CompleteTestCheckoutBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid checkout completion request." });
    return;
  }
  const { orderId, sessionId, action } = parsed.data;

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.id, orderId));

  if (!order || order.stripeSessionId !== sessionId) {
    res.status(404).json({ error: "Checkout session not found." });
    return;
  }

  if (action === "pay") {
    await markOrderPaidIdempotently({
      stripeEventId: `evt_test_${sessionId}`,
      eventType: "checkout.session.completed",
      orderId: order.id,
      stripePaymentIntentId: `pi_test_${order.id}`,
    });
  } else {
    // Payment failed or cancelled: release reserved stock & promo, keep cart intact!
    await releaseOrderReservation(order.id, "cancelled");
  }

  const hydrated = await getHydratedOrderById(order.id);
  res.json(hydrated);
});

router.get("/orders/by-session/:sessionId", async (req, res) => {
  const parsed = GetOrderBySessionParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid session ID." });
    return;
  }
  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.stripeSessionId, parsed.data.sessionId));

  if (!order) {
    res.status(404).json({ error: "Order not found." });
    return;
  }

  const [hydrated] = await hydrateOrders([order]);
  res.json(hydrated);
});

export default router;
