import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import multer from "multer";
import { and, asc, desc, eq, ilike, lte, or, sql } from "drizzle-orm";
import { generateSecret, generateURI, verifySync } from "otplib";
import {
  db,
  usersTable,
  productsTable,
  productVariantsTable,
  promoCodesTable,
  shippingRatesTable,
  ordersTable,
  auditLogsTable,
} from "@workspace/db";
import {
  VerifyAdmin2faBody,
  AdminCreateProductBody,
  AdminUpdateProductParams,
  AdminUpdateProductBody,
  AdminDeleteProductParams,
  AdminCreateVariantParams,
  AdminCreateVariantBody,
  AdminUpdateVariantParams,
  AdminUpdateVariantBody,
  AdminDeleteVariantParams,
  AdminCreatePromoBody,
  AdminUpdatePromoParams,
  AdminUpdatePromoBody,
  AdminDeletePromoParams,
  AdminCreateShippingRateBody,
  AdminUpdateShippingRateParams,
  AdminUpdateShippingRateBody,
  AdminDeleteShippingRateParams,
  AdminListOrdersQueryParams,
  AdminUpdateOrderParams,
  AdminUpdateOrderBody,
  AdminRefundOrderParams,
  AdminRefundOrderBody,
} from "@workspace/api-zod";
import { requireAdmin, requireAdminWith2FA } from "../middlewares/auth";
import {
  ADMIN_2FA_COOKIE,
  MAX_IMAGE_BYTES,
  authRateLimiter,
  baseCookieOptions,
  createAdmin2faToken,
  validateUploadedImage,
} from "../lib/security";
import { hydrateOrders, hydrateProducts, serializeVariant } from "../lib/serializers";
import { recordAuditLog } from "../lib/audit";
import { sendOrderEmail } from "../lib/email";
import { isStripeConfigured, getStripeClient } from "../lib/stripe";

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
});

const UPLOADS_DIR = path.resolve(process.cwd(), "uploads");

// --- Admin 2FA Status, Setup & Verification (requires admin role, not yet 2FA cookie) ---

router.get("/admin/2fa/status", requireAdmin, async (req, res) => {
  const user = req.authUser!;
  res.json({
    isAdmin: user.role === "admin",
    twoFactorConfigured: Boolean(user.twoFactorEnabled && user.totpSecret),
    twoFactorVerified: Boolean(req.admin2faVerified && user.twoFactorEnabled),
  });
});

router.post("/admin/2fa/setup", requireAdmin, authRateLimiter, async (req, res) => {
  const user = req.authUser!;
  const secret = user.totpSecret && !user.twoFactorEnabled ? user.totpSecret : generateSecret();
  const otpauthUri = generateURI({
    issuer: "NordicGoods Admin",
    label: user.email,
    secret,
  });

  await db
    .update(usersTable)
    .set({ totpSecret: secret, updatedAt: new Date() })
    .where(eq(usersTable.id, user.id));

  await recordAuditLog({
    adminUserId: user.id,
    action: "admin.2fa.setup_initiated",
    entityType: "user",
    entityId: user.id,
    summary: "Initiated mandatory TOTP 2FA setup",
  });

  res.json({ secret, otpauthUri });
});

router.post("/admin/2fa/verify", requireAdmin, authRateLimiter, async (req, res) => {
  const parsed = VerifyAdmin2faBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid 6-digit authenticator code." });
    return;
  }
  const user = req.authUser!;
  if (!user.totpSecret) {
    res.status(400).json({ error: "Two-factor authentication has not been set up yet." });
    return;
  }

  const check = verifySync({ token: parsed.data.code, secret: user.totpSecret });
  if (!check.valid) {
    res.status(401).json({ error: "Invalid authenticator code. Please try again." });
    return;
  }

  if (!user.twoFactorEnabled) {
    await db
      .update(usersTable)
      .set({ twoFactorEnabled: true, updatedAt: new Date() })
      .where(eq(usersTable.id, user.id));
  }

  res.cookie(ADMIN_2FA_COOKIE, createAdmin2faToken(user.id), {
    ...baseCookieOptions("strict"),
    maxAge: 8 * 60 * 60 * 1000,
  });

  await recordAuditLog({
    adminUserId: user.id,
    action: "admin.2fa.verified",
    entityType: "user",
    entityId: user.id,
    summary: "Verified admin 2FA session",
  });

  res.json({
    isAdmin: true,
    twoFactorConfigured: true,
    twoFactorVerified: true,
  });
});

// --- All routes below enforce admin role AND verified 2FA server-side ---

router.get("/admin/dashboard", requireAdminWith2FA, async (_req, res) => {
  const [revenueRows, statusCounts, lowStockRows, recentOrderRows, auditRows] = await Promise.all([
    db
      .select({
        currency: ordersTable.currency,
        netRevenue: sql<number>`COALESCE(SUM(${ordersTable.totalCents} - ${ordersTable.refundedCents}), 0)::int`,
      })
      .from(ordersTable)
      .where(sql`${ordersTable.status} IN ('paid', 'shipped', 'delivered', 'refunded')`)
      .groupBy(ordersTable.currency),
    db
      .select({
        status: ordersTable.status,
        count: sql<number>`count(*)::int`,
      })
      .from(ordersTable)
      .groupBy(ordersTable.status),
    db
      .select()
      .from(productVariantsTable)
      .where(lte(sql`(${productVariantsTable.stockCount} - ${productVariantsTable.reservedCount})`, 5))
      .orderBy(asc(productVariantsTable.stockCount))
      .limit(10),
    db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).limit(8),
    db.select().from(auditLogsTable).orderBy(desc(auditLogsTable.createdAt)).limit(10),
  ]);

  let revenueEurCents = 0;
  let revenueChfCents = 0;
  for (const r of revenueRows) {
    if (r.currency === "EUR") revenueEurCents = r.netRevenue;
    if (r.currency === "CHF") revenueChfCents = r.netRevenue;
  }

  const countByStatus = new Map(statusCounts.map((s) => [s.status, s.count]));
  const totalOrders = statusCounts.reduce((acc, s) => acc + s.count, 0);

  const recentOrders = await hydrateOrders(recentOrderRows);

  res.json({
    revenueEurCents,
    revenueChfCents,
    totalOrders,
    pendingOrders: countByStatus.get("pending") ?? 0,
    paidOrders: countByStatus.get("paid") ?? 0,
    shippedOrders: countByStatus.get("shipped") ?? 0,
    lowStockVariants: lowStockRows.map(serializeVariant),
    recentOrders,
    recentAuditLogs: auditRows.map((a) => ({
      id: a.id,
      adminUserId: a.adminUserId,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      summary: a.summary,
      createdAt: a.createdAt.toISOString(),
    })),
  });
});

// Validated product image upload (MIME + magic bytes + 5MB limit)
router.post(
  "/admin/upload-image",
  requireAdminWith2FA,
  upload.fields([
    { name: "file", maxCount: 1 },
    { name: "image", maxCount: 1 },
  ]),
  async (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const file = files?.file?.[0] ?? files?.image?.[0];
    if (!file) {
      res.status(400).json({ error: "No image file provided." });
    return;
    }
    const validation = validateUploadedImage(file.buffer, file.mimetype);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
    return;
    }

    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    const filename = `img-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${validation.ext}`;
    await fs.writeFile(path.join(UPLOADS_DIR, filename), file.buffer);

    const url = `/api/uploads/${filename}`;
    await recordAuditLog({
      adminUserId: req.authUser!.id,
      action: "image.uploaded",
      entityType: "media",
      entityId: filename,
      summary: `Uploaded product image (${file.mimetype}, ${file.size} bytes)`,
    });

    res.status(201).json({ url });
  },
);

// --- Products & Variants ---

router.get("/admin/products", requireAdminWith2FA, async (_req, res) => {
  const rows = await db.select().from(productsTable).orderBy(desc(productsTable.createdAt));
  res.json(await hydrateProducts(rows));
});

router.post("/admin/products", requireAdminWith2FA, async (req, res) => {
  const parsed = AdminCreateProductBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid product data." });
    return;
  }
  const d = parsed.data;
  const [created] = await db
    .insert(productsTable)
    .values({
      name: d.name,
      slug: d.slug.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
      description: d.description,
      materials: d.materials ?? null,
      dimensions: d.dimensions ?? null,
      careInstructions: d.careInstructions ?? null,
      categoryId: d.categoryId,
      images: d.images ?? [],
      active: d.active ?? true,
      featured: d.featured ?? false,
    })
    .returning();

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "product.created",
    entityType: "product",
    entityId: created.id,
    summary: `Created product ${created.name}`,
  });

  const [hydrated] = await hydrateProducts([created]);
  res.status(201).json(hydrated);
});

router.patch("/admin/products/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminUpdateProductParams.safeParse(req.params);
  const b = AdminUpdateProductBody.safeParse(req.body);
  if (!p.success || !b.success) {
    res.status(400).json({ error: "Invalid product update." });
    return;
  }

  const [updated] = await db
    .update(productsTable)
    .set({ ...b.data, updatedAt: new Date() })
    .where(eq(productsTable.id, p.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Product not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "product.updated",
    entityType: "product",
    entityId: updated.id,
    summary: `Updated product ${updated.name}`,
  });

  const [hydrated] = await hydrateProducts([updated]);
  res.json(hydrated);
});

router.delete("/admin/products/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminDeleteProductParams.safeParse(req.params);
  if (!p.success) {
    res.status(400).json({ error: "Invalid product ID." });
    return;
  }

  const [deleted] = await db
    .delete(productsTable)
    .where(eq(productsTable.id, p.data.id))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Product not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "product.deleted",
    entityType: "product",
    entityId: deleted.id,
    summary: `Deleted product ${deleted.name}`,
  });

  res.json({ message: "Product deleted." });
});

router.post("/admin/products/:productId/variants", requireAdminWith2FA, async (req, res) => {
  const p = AdminCreateVariantParams.safeParse(req.params);
  const b = AdminCreateVariantBody.safeParse(req.body);
  if (!p.success || !b.success) {
    res.status(400).json({ error: "Invalid variant data." });
    return;
  }

  const [created] = await db
    .insert(productVariantsTable)
    .values({
      productId: p.data.productId,
      sku: b.data.sku.toUpperCase(),
      name: b.data.name,
      size: b.data.size ?? null,
      color: b.data.color ?? null,
      colorHex: b.data.colorHex ?? null,
      priceEurCents: b.data.priceEurCents,
      priceChfCents: b.data.priceChfCents,
      stockCount: b.data.stockCount,
    })
    .returning();

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "variant.created",
    entityType: "variant",
    entityId: created.id,
    summary: `Created variant ${created.sku} (EUR ${created.priceEurCents}, CHF ${created.priceChfCents}, stock ${created.stockCount})`,
  });

  res.status(201).json(serializeVariant(created));
});

router.patch("/admin/variants/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminUpdateVariantParams.safeParse(req.params);
  const b = AdminUpdateVariantBody.safeParse(req.body);
  if (!p.success || !b.success) {
    res.status(400).json({ error: "Invalid variant update." });
    return;
  }

  const [updated] = await db
    .update(productVariantsTable)
    .set({ ...b.data, updatedAt: new Date() })
    .where(eq(productVariantsTable.id, p.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Variant not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "variant.updated",
    entityType: "variant",
    entityId: updated.id,
    summary: `Updated variant ${updated.sku} (stock: ${updated.stockCount})`,
  });

  res.json(serializeVariant(updated));
});

router.delete("/admin/variants/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminDeleteVariantParams.safeParse(req.params);
  if (!p.success) {
    res.status(400).json({ error: "Invalid variant ID." });
    return;
  }

  const [deleted] = await db
    .delete(productVariantsTable)
    .where(eq(productVariantsTable.id, p.data.id))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Variant not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "variant.deleted",
    entityType: "variant",
    entityId: deleted.id,
    summary: `Deleted variant ${deleted.sku}`,
  });

  res.json({ message: "Variant deleted." });
});

// --- Promo Codes ---

router.get("/admin/promos", requireAdminWith2FA, async (_req, res) => {
  const rows = await db.select().from(promoCodesTable).orderBy(desc(promoCodesTable.createdAt));
  res.json(
    rows.map((r) => ({
      id: r.id,
      code: r.code,
      discountType: r.discountType as "percentage" | "fixed_eur_chf",
      value: r.value,
      valueChf: r.valueChf,
      minSpendEurCents: r.minSpendEurCents,
      minSpendChfCents: r.minSpendChfCents,
      maxUsesTotal: r.maxUsesTotal,
      maxUsesPerCustomer: r.maxUsesPerCustomer,
      usedCount: r.usedCount,
      startsAt: r.startsAt ? r.startsAt.toISOString() : null,
      endsAt: r.endsAt ? r.endsAt.toISOString() : null,
      active: r.active,
    })),
  );
});

router.post("/admin/promos", requireAdminWith2FA, async (req, res) => {
  const b = AdminCreatePromoBody.safeParse(req.body);
  if (!b.success) {
    res.status(400).json({ error: "Invalid promo code data." });
    return;
  }

  const d = b.data;
  const [created] = await db
    .insert(promoCodesTable)
    .values({
      code: d.code.trim().toUpperCase(),
      discountType: d.discountType,
      value: d.value,
      valueChf: d.valueChf ?? null,
      minSpendEurCents: d.minSpendEurCents ?? 0,
      minSpendChfCents: d.minSpendChfCents ?? 0,
      maxUsesTotal: d.maxUsesTotal ?? null,
      maxUsesPerCustomer: d.maxUsesPerCustomer ?? null,
      startsAt: d.startsAt ? new Date(d.startsAt) : null,
      endsAt: d.endsAt ? new Date(d.endsAt) : null,
      active: d.active ?? true,
    })
    .returning();

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "promo.created",
    entityType: "promo_code",
    entityId: created.id,
    summary: `Created promo code ${created.code}`,
  });

  res.status(201).json({
    ...created,
    startsAt: created.startsAt ? created.startsAt.toISOString() : null,
    endsAt: created.endsAt ? created.endsAt.toISOString() : null,
  });
});

router.patch("/admin/promos/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminUpdatePromoParams.safeParse(req.params);
  const b = AdminUpdatePromoBody.safeParse(req.body);
  if (!p.success || !b.success) {
    res.status(400).json({ error: "Invalid promo update." });
    return;
  }

  const updateValues: Record<string, unknown> = { ...b.data };
  if (typeof b.data.code === "string") updateValues.code = b.data.code.trim().toUpperCase();
  if (b.data.startsAt !== undefined) updateValues.startsAt = b.data.startsAt ? new Date(b.data.startsAt) : null;
  if (b.data.endsAt !== undefined) updateValues.endsAt = b.data.endsAt ? new Date(b.data.endsAt) : null;

  const [updated] = await db
    .update(promoCodesTable)
    .set(updateValues)
    .where(eq(promoCodesTable.id, p.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Promo code not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "promo.updated",
    entityType: "promo_code",
    entityId: updated.id,
    summary: `Updated promo code ${updated.code}`,
  });

  res.json({
    ...updated,
    startsAt: updated.startsAt ? updated.startsAt.toISOString() : null,
    endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
  });
});

router.delete("/admin/promos/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminDeletePromoParams.safeParse(req.params);
  if (!p.success) {
    res.status(400).json({ error: "Invalid promo ID." });
    return;
  }

  const [deleted] = await db
    .delete(promoCodesTable)
    .where(eq(promoCodesTable.id, p.data.id))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Promo code not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "promo.deleted",
    entityType: "promo_code",
    entityId: deleted.id,
    summary: `Deleted promo code ${deleted.code}`,
  });

  res.json({ message: "Promo code deleted." });
});

// --- Shipping Rates ---

router.get("/admin/shipping-rates", requireAdminWith2FA, async (_req, res) => {
  const rows = await db
    .select()
    .from(shippingRatesTable)
    .orderBy(asc(shippingRatesTable.countryName));
  res.json(rows);
});

router.post("/admin/shipping-rates", requireAdminWith2FA, async (req, res) => {
  const b = AdminCreateShippingRateBody.safeParse(req.body);
  if (!b.success) {
    res.status(400).json({ error: "Invalid shipping rate data." });
    return;
  }

  const d = b.data;
  const [created] = await db
    .insert(shippingRatesTable)
    .values({
      countryCode: d.countryCode.toUpperCase(),
      countryName: d.countryName,
      currencyDefault: d.currencyDefault,
      flatRateEurCents: d.flatRateEurCents,
      flatRateChfCents: d.flatRateChfCents,
      freeShippingThresholdEurCents: d.freeShippingThresholdEurCents ?? null,
      freeShippingThresholdChfCents: d.freeShippingThresholdChfCents ?? null,
      vatRatePercent: d.vatRatePercent,
      estimatedDays: d.estimatedDays,
      active: d.active ?? true,
    })
    .returning();

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "shipping_rate.created",
    entityType: "shipping_rate",
    entityId: created.id,
    summary: `Added shipping rate for ${created.countryCode} (${created.countryName})`,
  });

  res.status(201).json(created);
});

router.patch("/admin/shipping-rates/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminUpdateShippingRateParams.safeParse(req.params);
  const b = AdminUpdateShippingRateBody.safeParse(req.body);
  if (!p.success || !b.success) {
    res.status(400).json({ error: "Invalid shipping rate update." });
    return;
  }

  const [updated] = await db
    .update(shippingRatesTable)
    .set(b.data)
    .where(eq(shippingRatesTable.id, p.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Shipping rate not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "shipping_rate.updated",
    entityType: "shipping_rate",
    entityId: updated.id,
    summary: `Updated shipping rate for ${updated.countryCode}`,
  });

  res.json(updated);
});

router.delete("/admin/shipping-rates/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminDeleteShippingRateParams.safeParse(req.params);
  if (!p.success) {
    res.status(400).json({ error: "Invalid shipping rate ID." });
    return;
  }

  const [deleted] = await db
    .delete(shippingRatesTable)
    .where(eq(shippingRatesTable.id, p.data.id))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Shipping rate not found." });
    return;
  }

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "shipping_rate.deleted",
    entityType: "shipping_rate",
    entityId: deleted.id,
    summary: `Removed shipping country ${deleted.countryCode}`,
  });

  res.json({ message: "Shipping rate deleted." });
});

// --- Orders & Refunds ---

router.get("/admin/orders", requireAdminWith2FA, async (req, res) => {
  const parsed = AdminListOrdersQueryParams.safeParse(req.query);
  const conditions = [];

  if (parsed.success) {
    if (parsed.data.status) {
      conditions.push(eq(ordersTable.status, parsed.data.status));
    }
    if (parsed.data.currency) {
      conditions.push(eq(ordersTable.currency, parsed.data.currency));
    }
    if (parsed.data.search && parsed.data.search.trim().length > 0) {
      const q = `%${parsed.data.search.trim()}%`;
      conditions.push(
        or(
          ilike(ordersTable.orderNumber, q),
          ilike(ordersTable.shippingCity, q),
          ilike(ordersTable.shippingCountryCode, q),
          ilike(ordersTable.trackingNumber, q),
        )!,
      );
    }
  }

  const rows = await db
    .select()
    .from(ordersTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(ordersTable.createdAt))
    .limit(100);

  res.json(await hydrateOrders(rows));
});

router.patch("/admin/orders/:id", requireAdminWith2FA, async (req, res) => {
  const p = AdminUpdateOrderParams.safeParse(req.params);
  const b = AdminUpdateOrderBody.safeParse(req.body);
  if (!p.success || !b.success) {
    res.status(400).json({ error: "Invalid order update." });
    return;
  }

  const [existing] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.id, p.data.id));

  if (!existing) {
    res.status(404).json({ error: "Order not found." });
    return;
  }

  const becameShipped = b.data.status === "shipped" && existing.status !== "shipped";
  const [updated] = await db
    .update(ordersTable)
    .set({
      ...(b.data.status ? { status: b.data.status } : {}),
      ...(b.data.trackingNumber !== undefined ? { trackingNumber: b.data.trackingNumber } : {}),
      ...(b.data.trackingCarrier !== undefined ? { trackingCarrier: b.data.trackingCarrier } : {}),
      ...(becameShipped ? { shippedAt: new Date() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(ordersTable.id, existing.id))
    .returning();

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "order.updated",
    entityType: "order",
    entityId: updated.id,
    summary: `Updated order ${updated.orderNumber} to status=${updated.status}${updated.trackingNumber ? ` tracking=${updated.trackingNumber}` : ""}`,
  });

  if (becameShipped) {
    await sendOrderEmail({
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      recipientEmail: updated.guestEmail,
      type: "shipment",
      currency: updated.currency,
      totalCents: updated.totalCents,
      trackingNumber: updated.trackingNumber,
      trackingCarrier: updated.trackingCarrier,
    });
  }

  const [hydrated] = await hydrateOrders([updated]);
  res.json(hydrated);
});

router.post("/admin/orders/:id/refund", requireAdminWith2FA, async (req, res) => {
  const p = AdminRefundOrderParams.safeParse(req.params);
  const b = AdminRefundOrderBody.safeParse(req.body);
  if (!p.success || !b.success) {
    res.status(400).json({ error: "Invalid refund request." });
    return;
  }

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.id, p.data.id));

  if (!order) {
    res.status(404).json({ error: "Order not found." });
    return;
  }
  if (!["paid", "shipped", "delivered", "refunded"].includes(order.status)) {
    res.status(400).json({ error: "Only paid orders can be refunded." });
    return;
  }

  const remainingRefundable = order.totalCents - order.refundedCents;
  const amountToRefund = b.data.amountCents ?? remainingRefundable;

  if (amountToRefund <= 0 || amountToRefund > remainingRefundable) {
    res.status(400).json({
      error: `Refund amount must be between 1 and ${remainingRefundable} minor units.`,
    });
    return;
  }

  if (isStripeConfigured() && order.stripePaymentIntentId && !order.stripePaymentIntentId.startsWith("pi_test_")) {
    const stripe = getStripeClient();
    await stripe.refunds.create({
      payment_intent: order.stripePaymentIntentId,
      amount: amountToRefund,
      reason: "requested_by_customer",
      metadata: { orderId: String(order.id), adminReason: b.data.reason },
    });
  }

  const newRefundedTotal = order.refundedCents + amountToRefund;
  const newStatus = newRefundedTotal >= order.totalCents ? "refunded" : order.status;

  const [updated] = await db
    .update(ordersTable)
    .set({
      refundedCents: newRefundedTotal,
      status: newStatus,
      updatedAt: new Date(),
    })
    .where(eq(ordersTable.id, order.id))
    .returning();

  await recordAuditLog({
    adminUserId: req.authUser!.id,
    action: "order.refunded",
    entityType: "order",
    entityId: updated.id,
    summary: `Issued ${updated.currency} ${(amountToRefund / 100).toFixed(2)} refund on ${updated.orderNumber}: ${b.data.reason}`,
  });

  await sendOrderEmail({
    orderId: updated.id,
    orderNumber: updated.orderNumber,
    recipientEmail: updated.guestEmail,
    type: "refund",
    currency: updated.currency,
    totalCents: updated.totalCents,
    refundAmountCents: amountToRefund,
  });

  const [hydrated] = await hydrateOrders([updated]);
  res.json(hydrated);
});

// --- Audit Logs ---

router.get("/admin/audit-logs", requireAdminWith2FA, async (_req, res) => {
  const rows = await db
    .select()
    .from(auditLogsTable)
    .orderBy(desc(auditLogsTable.createdAt))
    .limit(150);

  res.json(
    rows.map((a) => ({
      id: a.id,
      adminUserId: a.adminUserId,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      summary: a.summary,
      createdAt: a.createdAt.toISOString(),
    })),
  );
});

export default router;
