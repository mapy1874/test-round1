import { Router, type IRouter } from "express";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  db,
  categoriesTable,
  productsTable,
  shippingRatesTable,
} from "@workspace/db";
import { ListProductsQueryParams, GetProductParams } from "@workspace/api-zod";
import { hydrateProducts } from "../lib/serializers";
import { isStripeConfigured } from "../lib/stripe";

const router: IRouter = Router();

router.get("/store/detect-region", async (req, res) => {
  const cfCountry = (req.headers["cf-ipcountry"] || req.headers["x-vercel-ip-country"] || req.headers["x-country-code"]) as string | undefined;
  const acceptLang = (req.headers["accept-language"] || "").toLowerCase();

  let countryCode = "DE";
  if (cfCountry && /^[A-Za-z]{2}$/.test(cfCountry)) {
    countryCode = cfCountry.toUpperCase();
  } else if (acceptLang.includes("-ch")) {
    countryCode = "CH";
  } else if (acceptLang.includes("-fr")) {
    countryCode = "FR";
  } else if (acceptLang.includes("-at")) {
    countryCode = "AT";
  } else if (acceptLang.includes("-se")) {
    countryCode = "SE";
  } else if (acceptLang.includes("-dk")) {
    countryCode = "DK";
  }

  const [rate] = await db
    .select()
    .from(shippingRatesTable)
    .where(and(eq(shippingRatesTable.countryCode, countryCode), eq(shippingRatesTable.active, true)));

  const resolvedCountry = rate ? rate.countryCode : "DE";
  const currency = rate ? (rate.currencyDefault as "EUR" | "CHF") : resolvedCountry === "CH" ? "CHF" : "EUR";

  res.json({
    countryCode: resolvedCountry,
    currency,
    stripeConfigured: isStripeConfigured(),
  });
});

router.get("/categories", async (_req, res) => {
  const rows = await db
    .select({
      id: categoriesTable.id,
      slug: categoriesTable.slug,
      name: categoriesTable.name,
      description: categoriesTable.description,
      productCount: sql<number>`count(${productsTable.id}) FILTER (WHERE ${productsTable.active} = true)::int`,
    })
    .from(categoriesTable)
    .leftJoin(productsTable, eq(productsTable.categoryId, categoriesTable.id))
    .groupBy(categoriesTable.id)
    .orderBy(asc(categoriesTable.sortOrder), asc(categoriesTable.name));

  res.json(rows);
});

router.get("/products", async (req, res) => {
  const parsed = ListProductsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid product query parameters." });
    return;
  }
  const { category, search, featured, sort, currency } = parsed.data;

  const conditions = [eq(productsTable.active, true)];
  if (featured === true) {
    conditions.push(eq(productsTable.featured, true));
  }
  if (category) {
    const [cat] = await db
      .select({ id: categoriesTable.id })
      .from(categoriesTable)
      .where(eq(categoriesTable.slug, category));
    if (!cat) {
      res.json([]);
    return;
    }
    conditions.push(eq(productsTable.categoryId, cat.id));
  }
  if (search && search.trim().length > 0) {
    const q = `%${search.trim()}%`;
    conditions.push(
      or(
        ilike(productsTable.name, q),
        ilike(productsTable.description, q),
        ilike(productsTable.materials, q),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(productsTable)
    .where(and(...conditions))
    .orderBy(desc(productsTable.featured), desc(productsTable.createdAt));

  const hydrated = await hydrateProducts(rows);

  if (sort === "price_asc" || sort === "price_desc") {
    const useChf = currency === "CHF";
    hydrated.sort((a, b) => {
      const aMin = a.variants.length
        ? Math.min(...a.variants.map((v) => (useChf ? v.priceChfCents : v.priceEurCents)))
        : 0;
      const bMin = b.variants.length
        ? Math.min(...b.variants.map((v) => (useChf ? v.priceChfCents : v.priceEurCents)))
        : 0;
      return sort === "price_asc" ? aMin - bMin : bMin - aMin;
    });
  }

  res.json(hydrated);
});

router.get("/products/:slug", async (req, res) => {
  const parsed = GetProductParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid product slug." });
    return;
  }
  const [row] = await db
    .select()
    .from(productsTable)
    .where(and(eq(productsTable.slug, parsed.data.slug), eq(productsTable.active, true)));

  if (!row) {
    res.status(404).json({ error: "Product not found." });
    return;
  }

  const [hydrated] = await hydrateProducts([row]);
  res.json(hydrated);
});

router.get("/shipping-rates", async (_req, res) => {
  const rates = await db
    .select()
    .from(shippingRatesTable)
    .where(eq(shippingRatesTable.active, true))
    .orderBy(asc(shippingRatesTable.countryName));
  res.json(rates);
});

export default router;
