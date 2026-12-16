import { Router, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  db,
  usersTable,
  addressesTable,
  ordersTable,
  cartsTable,
} from "@workspace/db";
import {
  GetAccountOrderParams,
  CreateAddressBody,
  UpdateAddressParams,
  UpdateAddressBody,
  DeleteAddressParams,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";
import { hydrateOrders } from "../lib/serializers";
import { ADMIN_2FA_COOKIE } from "../lib/security";

const router: IRouter = Router();

router.get("/account/me", requireAuth, async (req, res) => {
  const user = req.authUser!;
  res.json({
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role as "customer" | "admin",
    twoFactorEnabled: user.twoFactorEnabled,
    twoFactorVerified: Boolean(req.admin2faVerified),
    preferredCurrency: (user.preferredCurrency as "EUR" | "CHF") ?? "EUR",
    createdAt: user.createdAt.toISOString(),
  });
});

router.get("/account/orders", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const rows = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.userId, userId))
    .orderBy(desc(ordersTable.createdAt));

  const hydrated = await hydrateOrders(rows);
  res.json(hydrated);
});

router.get("/account/orders/:id", requireAuth, async (req, res) => {
  const parsed = GetAccountOrderParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid order ID." });
    return;
  }
  // Server-side ownership check: customer can ONLY read their own orders
  const [order] = await db
    .select()
    .from(ordersTable)
    .where(
      and(
        eq(ordersTable.id, parsed.data.id),
        eq(ordersTable.userId, req.authUser!.id),
      ),
    );

  if (!order) {
    res.status(404).json({ error: "Order not found." });
    return;
  }

  const [hydrated] = await hydrateOrders([order]);
  res.json(hydrated);
});

router.get("/account/addresses", requireAuth, async (req, res) => {
  const rows = await db
    .select()
    .from(addressesTable)
    .where(eq(addressesTable.userId, req.authUser!.id))
    .orderBy(desc(addressesTable.isDefault), desc(addressesTable.createdAt));

  res.json(rows);
});

router.post("/account/addresses", requireAuth, async (req, res) => {
  const parsed = CreateAddressBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please fill in all required address fields." });
    return;
  }
  const userId = req.authUser!.id;
  const data = parsed.data;

  if (data.isDefault) {
    await db
      .update(addressesTable)
      .set({ isDefault: false })
      .where(eq(addressesTable.userId, userId));
  }

  const [created] = await db
    .insert(addressesTable)
    .values({
      userId,
      label: data.label,
      fullName: data.fullName,
      line1: data.line1,
      line2: data.line2 ?? null,
      postalCode: data.postalCode,
      city: data.city,
      countryCode: data.countryCode.toUpperCase(),
      isDefault: Boolean(data.isDefault),
    })
    .returning();

  res.status(201).json(created);
});

router.patch("/account/addresses/:id", requireAuth, async (req, res) => {
  const paramsParsed = UpdateAddressParams.safeParse(req.params);
  const bodyParsed = UpdateAddressBody.safeParse(req.body);
  if (!paramsParsed.success || !bodyParsed.success) {
    res.status(400).json({ error: "Invalid address update." });
    return;
  }

  const userId = req.authUser!.id;
  const [existing] = await db
    .select()
    .from(addressesTable)
    .where(and(eq(addressesTable.id, paramsParsed.data.id), eq(addressesTable.userId, userId)));

  if (!existing) {
    res.status(404).json({ error: "Address not found." });
    return;
  }

  if (bodyParsed.data.isDefault) {
    await db
      .update(addressesTable)
      .set({ isDefault: false })
      .where(eq(addressesTable.userId, userId));
  }

  const [updated] = await db
    .update(addressesTable)
    .set({
      label: bodyParsed.data.label,
      fullName: bodyParsed.data.fullName,
      line1: bodyParsed.data.line1,
      line2: bodyParsed.data.line2 ?? null,
      postalCode: bodyParsed.data.postalCode,
      city: bodyParsed.data.city,
      countryCode: bodyParsed.data.countryCode.toUpperCase(),
      isDefault: Boolean(bodyParsed.data.isDefault),
    })
    .where(and(eq(addressesTable.id, existing.id), eq(addressesTable.userId, userId)))
    .returning();

  res.json(updated);
});

router.delete("/account/addresses/:id", requireAuth, async (req, res) => {
  const paramsParsed = DeleteAddressParams.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: "Invalid address ID." });
    return;
  }

  const deleted = await db
    .delete(addressesTable)
    .where(
      and(
        eq(addressesTable.id, paramsParsed.data.id),
        eq(addressesTable.userId, req.authUser!.id),
      ),
    )
    .returning({ id: addressesTable.id });

  if (deleted.length === 0) {
    res.status(404).json({ error: "Address not found." });
    return;
  }

  res.json({ message: "Address removed." });
});

router.get("/account/export", requireAuth, async (req, res) => {
  const user = req.authUser!;
  const [addresses, orderRows] = await Promise.all([
    db.select().from(addressesTable).where(eq(addressesTable.userId, user.id)),
    db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.userId, user.id))
      .orderBy(desc(ordersTable.createdAt)),
  ]);
  const orders = await hydrateOrders(orderRows);

  res.json({
    exportedAt: new Date().toISOString(),
    profile: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role as "customer" | "admin",
      twoFactorEnabled: user.twoFactorEnabled,
      twoFactorVerified: Boolean(req.admin2faVerified),
      preferredCurrency: (user.preferredCurrency as "EUR" | "CHF") ?? "EUR",
      createdAt: user.createdAt.toISOString(),
    },
    addresses,
    orders,
  });
});

/**
 * GDPR / Swiss FADP right to erasure:
 * Deletes saved addresses, active cart, and personal profile fields,
 * while retaining anonymized order/invoice records as required by EU/Swiss tax law.
 */
router.delete("/account/me", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;

  await db.transaction(async (tx) => {
    await tx.delete(addressesTable).where(eq(addressesTable.userId, userId));
    await tx.delete(cartsTable).where(eq(cartsTable.userId, userId));

    // Preserve order financial & tax records while stripping PII
    await tx
      .update(ordersTable)
      .set({
        userId: null,
        guestEmail: null,
        shippingFullName: null,
        shippingLine1: null,
        shippingLine2: null,
        shippingPostalCode: null,
        anonymizedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(ordersTable.userId, userId));

    await tx
      .update(usersTable)
      .set({
        email: `deleted-${userId.slice(-8)}@erased.invalid`,
        fullName: null,
        totpSecret: null,
        twoFactorEnabled: false,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(usersTable.id, userId));
  });

  res.clearCookie(ADMIN_2FA_COOKIE, { path: "/" });
  res.json({
    message:
      "Your personal account data and saved addresses have been erased. Order financial records remain anonymized as required by tax law.",
  });
});

export default router;
