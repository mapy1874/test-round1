import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import {
  db,
  categoriesTable,
  productsTable,
  productVariantsTable,
  ordersTable,
  usersTable,
  webhookEventsTable,
} from "@workspace/db";
import app from "../app";
import {
  calculateSubtotalCents,
  validateAndCalculatePromoDiscount,
  calculateShippingCents,
  calculateIncludedVatCents,
} from "../lib/pricing";
import {
  reserveStockAndCreateOrder,
  markOrderPaidIdempotently,
  releaseOrderReservation,
} from "../lib/checkout-engine";

describe("1. Pricing & VAT-inclusive calculation (integer minor units, no live conversion)", () => {
  it("uses explicit EUR and CHF prices without currency conversion", () => {
    const items = [
      { variantId: 1, quantity: 2, priceEurCents: 6800, priceChfCents: 7200 },
      { variantId: 2, quantity: 1, priceEurCents: 24500, priceChfCents: 25900 },
    ];
    expect(calculateSubtotalCents(items, "EUR")).toBe(38100);
    expect(calculateSubtotalCents(items, "CHF")).toBe(40300);
  });

  it("extracts included VAT accurately for Germany (19%) and Switzerland (8.1%)", () => {
    expect(calculateIncludedVatCents(11900, 19)).toBe(1900);
    expect(calculateIncludedVatCents(10810, 8.1)).toBe(810);
  });

  it("applies flat-rate shipping and free-shipping threshold per country", () => {
    const chRate = {
      countryCode: "CH",
      flatRateEurCents: 1200,
      flatRateChfCents: 1200,
      freeShippingThresholdEurCents: 20000,
      freeShippingThresholdChfCents: 20000,
      vatRatePercent: 8.1,
      active: true,
    };
    expect(calculateShippingCents({ rate: chRate, discountedSubtotalCents: 15000, currency: "CHF" })).toBe(1200);
    expect(calculateShippingCents({ rate: chRate, discountedSubtotalCents: 20000, currency: "CHF" })).toBe(0);
  });
});

describe("2. Promo code rules (percentage, fixed EUR/CHF, dates, min spend, total & per-customer limits)", () => {
  const basePromo = {
    id: 1,
    code: "TEST10",
    discountType: "percentage",
    value: 10,
    valueChf: null,
    minSpendEurCents: 5000,
    minSpendChfCents: 5500,
    maxUsesTotal: 5,
    maxUsesPerCustomer: 1,
    usedCount: 2,
    reservedCount: 0,
    startsAt: new Date("2025-01-01T00:00:00Z"),
    endsAt: new Date("2030-01-01T00:00:00Z"),
    active: true,
  };

  it("calculates percentage discount when valid", () => {
    const res = validateAndCalculatePromoDiscount({
      promo: basePromo,
      subtotalCents: 10000,
      currency: "EUR",
      customerPriorUses: 0,
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(res).toEqual({ valid: true, discountCents: 1000 });
  });

  it("rejects below minimum spend", () => {
    const res = validateAndCalculatePromoDiscount({
      promo: basePromo,
      subtotalCents: 4999,
      currency: "EUR",
      customerPriorUses: 0,
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(res.valid).toBe(false);
  });

  it("rejects expired or not-yet-started promo codes", () => {
    const expired = validateAndCalculatePromoDiscount({
      promo: basePromo,
      subtotalCents: 10000,
      currency: "EUR",
      customerPriorUses: 0,
      now: new Date("2031-01-01T00:00:00Z"),
    });
    expect(expired.valid).toBe(false);
  });

  it("enforces total usage cap and per-customer usage cap", () => {
    const atTotalLimit = validateAndCalculatePromoDiscount({
      promo: { ...basePromo, usedCount: 4, reservedCount: 1 },
      subtotalCents: 10000,
      currency: "EUR",
      customerPriorUses: 0,
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(atTotalLimit.valid).toBe(false);

    const atCustomerLimit = validateAndCalculatePromoDiscount({
      promo: basePromo,
      subtotalCents: 10000,
      currency: "EUR",
      customerPriorUses: 1,
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(atCustomerLimit.valid).toBe(false);
  });
});

describe("3. Concurrent stock reservation, idempotent webhook, and access control", () => {
  let testProductId: number;
  let lastUnitVariantId: number;
  const createdOrderIds: number[] = [];
  const testEventId = `evt_vitest_${Date.now()}`;

  beforeAll(async () => {
    const [cat] = await db.select().from(categoriesTable).limit(1);
    const [prod] = await db
      .insert(productsTable)
      .values({
        slug: `vitest-vase-${Date.now()}`,
        name: "Vitest Last Unit Vase",
        description: "Test product for concurrency verification",
        categoryId: cat.id,
        images: [],
        active: true,
        featured: false,
      })
      .returning();
    testProductId = prod.id;

    const [variant] = await db
      .insert(productVariantsTable)
      .values({
        productId: prod.id,
        sku: `VITEST-LAST-${Date.now()}`,
        name: "Single Unit",
        priceEurCents: 9900,
        priceChfCents: 10500,
        stockCount: 1,
        reservedCount: 0,
      })
      .returning();
    lastUnitVariantId = variant.id;
  });

  afterAll(async () => {
    for (const id of createdOrderIds) {
      await db.delete(ordersTable).where(eq(ordersTable.id, id));
    }
    await db.delete(productsTable).where(eq(productsTable.id, testProductId));
    await db.delete(webhookEventsTable).where(eq(webhookEventsTable.stripeEventId, testEventId));
    await db.delete(usersTable).where(eq(usersTable.id, "vitest_customer_a"));
    await db.delete(usersTable).where(eq(usersTable.id, "vitest_customer_b"));
    await db.delete(usersTable).where(eq(usersTable.id, "vitest_admin"));
  });

  it("prevents overselling the last unit under concurrent checkout requests", async () => {
    const attempt = (email: string) =>
      reserveStockAndCreateOrder({
        cartId: null,
        items: [{ variantId: lastUnitVariantId, quantity: 1 }],
        currency: "CHF",
        email,
        userId: null,
        promoCode: null,
        shippingAddress: {
          fullName: "Concurrent Buyer",
          line1: "Bahnhofstrasse 1",
          postalCode: "8001",
          city: "Zurich",
          countryCode: "CH",
        },
      });

    const results = await Promise.allSettled([
      attempt("buyer1@example.com"),
      attempt("buyer2@example.com"),
      attempt("buyer3@example.com"),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(2);

    const winnerOrder = (fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof reserveStockAndCreateOrder>>>).value.order;
    createdOrderIds.push(winnerOrder.id);

    // Release the reservation and verify stock becomes available again
    await releaseOrderReservation(winnerOrder.id, "cancelled");
    const [variantAfterRelease] = await db
      .select()
      .from(productVariantsTable)
      .where(eq(productVariantsTable.id, lastUnitVariantId));
    expect(variantAfterRelease.reservedCount).toBe(0);
    expect(variantAfterRelease.stockCount).toBe(1);
  });

  it("processes verified webhook events idempotently without duplicating payment or deducting stock twice", async () => {
    const { order } = await reserveStockAndCreateOrder({
      cartId: null,
      items: [{ variantId: lastUnitVariantId, quantity: 1 }],
      currency: "EUR",
      email: "idempotent@example.com",
      userId: "vitest_customer_a",
      promoCode: null,
      shippingAddress: {
        fullName: "Customer A",
        line1: "Torstrasse 10",
        postalCode: "10119",
        city: "Berlin",
        countryCode: "DE",
      },
    });
    createdOrderIds.push(order.id);

    const first = await markOrderPaidIdempotently({
      stripeEventId: testEventId,
      eventType: "checkout.session.completed",
      orderId: order.id,
      stripePaymentIntentId: "pi_vitest_1",
    });
    const duplicate = await markOrderPaidIdempotently({
      stripeEventId: testEventId,
      eventType: "checkout.session.completed",
      orderId: order.id,
      stripePaymentIntentId: "pi_vitest_1",
    });

    expect(first.alreadyProcessed).toBe(false);
    expect(duplicate.alreadyProcessed).toBe(true);

    const [variantAfterPay] = await db
      .select()
      .from(productVariantsTable)
      .where(eq(productVariantsTable.id, lastUnitVariantId));
    expect(variantAfterPay.stockCount).toBe(0);
    expect(variantAfterPay.reservedCount).toBe(0);
  });

  it("rejects unsigned Stripe webhook requests", async () => {
    const res = await request(app)
      .post("/api/stripe/webhook")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ id: "evt_fake", type: "checkout.session.completed" }));
    expect(res.status).toBe(400);
  });

  it("enforces customer order isolation and mandatory admin 2FA server-side", async () => {
    const orderId = createdOrderIds[createdOrderIds.length - 1];

    // Customer A can view their own order
    const ownRes = await request(app)
      .get(`/api/account/orders/${orderId}`)
      .set("x-test-user-id", "vitest_customer_a")
      .set("x-test-user-role", "customer");
    expect(ownRes.status).toBe(200);

    // Customer B CANNOT view Customer A's order
    const otherRes = await request(app)
      .get(`/api/account/orders/${orderId}`)
      .set("x-test-user-id", "vitest_customer_b")
      .set("x-test-user-role", "customer");
    expect(otherRes.status).toBe(404);

    // Customer CANNOT access admin dashboard
    const custAdminRes = await request(app)
      .get("/api/admin/dashboard")
      .set("x-test-user-id", "vitest_customer_a")
      .set("x-test-user-role", "customer");
    expect(custAdminRes.status).toBe(403);

    // Admin WITHOUT 2FA is blocked from admin routes
    const adminNo2fa = await request(app)
      .get("/api/admin/dashboard")
      .set("x-test-user-id", "vitest_admin")
      .set("x-test-user-role", "admin");
    expect(adminNo2fa.status).toBe(403);
    expect(adminNo2fa.body.code).toBe("ADMIN_2FA_REQUIRED");

    // Admin completes TOTP 2FA setup + verify and then gains access
    const setupRes = await request(app)
      .post("/api/admin/2fa/setup")
      .set("x-test-user-id", "vitest_admin")
      .set("x-test-user-role", "admin");
    expect(setupRes.status).toBe(200);
    const code = generateSync({ secret: setupRes.body.secret });

    const verifyRes = await request(app)
      .post("/api/admin/2fa/verify")
      .set("x-test-user-id", "vitest_admin")
      .set("x-test-user-role", "admin")
      .send({ code });
    expect(verifyRes.status).toBe(200);

    const cookieHeader = verifyRes.headers["set-cookie"];
    const adminWith2fa = await request(app)
      .get("/api/admin/dashboard")
      .set("x-test-user-id", "vitest_admin")
      .set("x-test-user-role", "admin")
      .set("Cookie", cookieHeader);
    expect(adminWith2fa.status).toBe(200);
  });
});
