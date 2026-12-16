import { eq } from "drizzle-orm";
import {
  db,
  categoriesTable,
  productsTable,
  productVariantsTable,
  shippingRatesTable,
  promoCodesTable,
} from "@workspace/db";

async function seed() {
  console.log("Seeding NordicGoods catalogue, EU/CH shipping rates, and promo codes...");

  const categoryDefs = [
    { slug: "ceramics", name: "Ceramics & Stoneware", description: "Wheel-thrown stoneware vessels and tableware fired in small Nordic batches.", sortOrder: 1 },
    { slug: "lighting", name: "Sculptural Lighting", description: "Architectural table and pendant lamps crafted in brushed brass and opal glass.", sortOrder: 2 },
    { slug: "furniture", name: "Oak Furniture", description: "FSC-certified solid white oak seating and occasional pieces.", sortOrder: 3 },
    { slug: "textiles", name: "Linen & Wool Textiles", description: "Belgian linen and Norwegian wool throws loomed for quiet warmth.", sortOrder: 4 },
    { slug: "objects", name: "Table & Living Objects", description: "Tactile everyday vessels, carafes, and serving trays.", sortOrder: 5 },
  ];

  const catIds = new Map<string, number>();
  for (const c of categoryDefs) {
    const [row] = await db
      .insert(categoriesTable)
      .values(c)
      .onConflictDoUpdate({
        target: categoriesTable.slug,
        set: { name: c.name, description: c.description, sortOrder: c.sortOrder },
      })
      .returning();
    catIds.set(c.slug, row.id);
  }

  const productDefs = [
    {
      slug: "solvik-stoneware-vase",
      name: "Solvik Fluted Stoneware Vase",
      description: "Hand-thrown matte stoneware vase finished with a tactile raw-clay exterior and waterproof glazed interior. Designed to hold single sculptural branches or dried grasses.",
      materials: "100% high-fired stoneware clay, matte mineral glaze",
      dimensions: "Small: H 18 cm x Ø 12 cm | Tall: H 28 cm x Ø 14 cm",
      careInstructions: "Hand wash with lukewarm water and mild soap.",
      categorySlug: "ceramics",
      images: ["/images/product-vase.jpg"],
      featured: true,
      variants: [
        { sku: "NG-VAS-S-OAT", name: "Small / Raw Oat", size: "Small", color: "Raw Oat", colorHex: "#E6DDD0", priceEurCents: 6800, priceChfCents: 7200, stockCount: 18 },
        { sku: "NG-VAS-T-OAT", name: "Tall / Raw Oat", size: "Tall", color: "Raw Oat", colorHex: "#E6DDD0", priceEurCents: 9400, priceChfCents: 9800, stockCount: 12 },
        { sku: "NG-VAS-T-SLATE", name: "Tall / Fjord Slate", size: "Tall", color: "Fjord Slate", colorHex: "#555B60", priceEurCents: 9400, priceChfCents: 9800, stockCount: 4 },
      ],
    },
    {
      slug: "lyngby-opal-table-lamp",
      name: "Lyngby Opal Glass Table Lamp",
      description: "Mouth-blown triplex opal glass dome resting on a turned solid smoked-oak base. Emits a diffused, glare-free 2700K glow ideal for bedside tables and reading corners.",
      materials: "Mouth-blown opal glass, oiled smoked oak, braided linen cord",
      dimensions: "H 31 cm x Ø 22 cm, 2m fabric cable with inline dimmer",
      careInstructions: "Wipe glass with a dry microfiber cloth. Dust oak base lightly.",
      categorySlug: "lighting",
      images: ["/images/product-lamp.jpg"],
      featured: true,
      variants: [
        { sku: "NG-LMP-OAK-STD", name: "Standard / Smoked Oak", size: "Standard", color: "Smoked Oak", colorHex: "#6B5642", priceEurCents: 24500, priceChfCents: 25900, stockCount: 9 },
        { sku: "NG-LMP-BRS-STD", name: "Standard / Brushed Brass", size: "Standard", color: "Brushed Brass", colorHex: "#B89B5E", priceEurCents: 27900, priceChfCents: 29500, stockCount: 5 },
      ],
    },
    {
      slug: "aarhus-white-oak-stool",
      name: "Aarhus Solid Oak Low Stool",
      description: "Mortise-and-tenon occasional stool crafted from kiln-dried European white oak. Doubles effortlessly as a sculptural side table or hallway perch.",
      materials: "FSC-certified solid European white oak, natural matte soap finish",
      dimensions: "W 44 cm x D 32 cm x H 45 cm",
      careInstructions: "Re-treat annually with natural white-pigmented wood soap.",
      categorySlug: "furniture",
      images: ["/images/product-chair.jpg"],
      featured: true,
      variants: [
        { sku: "NG-STL-NAT", name: "Natural Soaped Oak", size: "45 cm", color: "Natural Oak", colorHex: "#C9B08F", priceEurCents: 32000, priceChfCents: 33500, stockCount: 7 },
        { sku: "NG-STL-SMK", name: "Dark Smoked Oak", size: "45 cm", color: "Smoked Oak", colorHex: "#4E3E30", priceEurCents: 34500, priceChfCents: 36000, stockCount: 3 },
      ],
    },
    {
      slug: "bergen-lambswool-throw",
      name: "Bergen Herringbone Wool Throw",
      description: "Generously proportioned throw woven in a subtle herringbone twill from undyed Norwegian lambswool. Breathable warmth with hand-knotted fringe edges.",
      materials: "100% pure Norwegian lambswool (340 g/m²)",
      dimensions: "135 cm x 200 cm",
      careInstructions: "Air outdoors to refresh. Dry clean or cold wool wash only.",
      categorySlug: "textiles",
      images: ["/images/product-throw.jpg"],
      featured: true,
      variants: [
        { sku: "NG-THR-BIRCH", name: "135x200 / Birch Ecru", size: "135x200 cm", color: "Birch Ecru", colorHex: "#E8E2D5", priceEurCents: 14800, priceChfCents: 15500, stockCount: 15 },
        { sku: "NG-THR-MOSS", name: "135x200 / Pine Moss", size: "135x200 cm", color: "Pine Moss", colorHex: "#4A5A4A", priceEurCents: 14800, priceChfCents: 15500, stockCount: 11 },
      ],
    },
    {
      slug: "koster-borosilicate-carafe",
      name: "Koster Glass Carafe & Tumbler Set",
      description: "Minimalist bedside and dining carafe with a precision-fitted drinking tumbler that serves as a dust lid. Crafted from heat-resistant borosilicate glass.",
      materials: "Hand-blown borosilicate glass",
      dimensions: "Carafe 850 ml (H 22 cm) + Tumbler 220 ml",
      careInstructions: "Dishwasher safe on top rack.",
      categorySlug: "objects",
      images: ["/images/product-carafe.jpg"],
      featured: false,
      variants: [
        { sku: "NG-CRF-CLR", name: "850ml / Clear Glass", size: "850 ml", color: "Clear", colorHex: "#DFE6E8", priceEurCents: 5400, priceChfCents: 5800, stockCount: 24 },
        { sku: "NG-CRF-SMK", name: "850ml / Smoke Tint", size: "850 ml", color: "Smoke", colorHex: "#7A7F82", priceEurCents: 5900, priceChfCents: 6400, stockCount: 14 },
      ],
    },
    {
      slug: "malmo-travertine-tray",
      name: "Malmö Honed Travertine Tray",
      description: "Carved from a single block of open-pore Italian travertine with softly chamfered edges. Grounding architectural anchor for keys, candles, or bath essentials.",
      materials: "100% honed natural travertine with felt underside pads",
      dimensions: "Medium: 24 x 14 cm | Large: 34 x 18 cm",
      careInstructions: "Wipe spills promptly with a damp cloth; avoid acidic cleaners.",
      categorySlug: "objects",
      images: ["/images/product-tray.jpg"],
      featured: false,
      variants: [
        { sku: "NG-TRY-M-TRV", name: "Medium / Sand Travertine", size: "Medium", color: "Sand", colorHex: "#D6CBB8", priceEurCents: 7800, priceChfCents: 8400, stockCount: 10 },
        { sku: "NG-TRY-L-TRV", name: "Large / Sand Travertine", size: "Large", color: "Sand", colorHex: "#D6CBB8", priceEurCents: 11200, priceChfCents: 11900, stockCount: 2 },
      ],
    },
  ];

  for (const p of productDefs) {
    const categoryId = catIds.get(p.categorySlug)!;
    const [prod] = await db
      .insert(productsTable)
      .values({
        slug: p.slug,
        name: p.name,
        description: p.description,
        materials: p.materials,
        dimensions: p.dimensions,
        careInstructions: p.careInstructions,
        categoryId,
        images: p.images,
        active: true,
        featured: p.featured,
      })
      .onConflictDoUpdate({
        target: productsTable.slug,
        set: {
          name: p.name,
          description: p.description,
          images: p.images,
          featured: p.featured,
        },
      })
      .returning();

    for (const v of p.variants) {
      const [existingVar] = await db
        .select()
        .from(productVariantsTable)
        .where(eq(productVariantsTable.sku, v.sku));
      if (!existingVar) {
        await db.insert(productVariantsTable).values({
          productId: prod.id,
          ...v,
        });
      }
    }
  }

  const shippingDefs = [
    { countryCode: "CH", countryName: "Switzerland", currencyDefault: "CHF", flatRateEurCents: 1200, flatRateChfCents: 1200, freeShippingThresholdEurCents: 20000, freeShippingThresholdChfCents: 20000, vatRatePercent: 8.1, estimatedDays: "2-3 business days", active: true },
    { countryCode: "DE", countryName: "Germany", currencyDefault: "EUR", flatRateEurCents: 890, flatRateChfCents: 950, freeShippingThresholdEurCents: 18000, freeShippingThresholdChfCents: 19000, vatRatePercent: 19.0, estimatedDays: "2-4 business days", active: true },
    { countryCode: "AT", countryName: "Austria", currencyDefault: "EUR", flatRateEurCents: 990, flatRateChfCents: 1050, freeShippingThresholdEurCents: 18000, freeShippingThresholdChfCents: 19000, vatRatePercent: 20.0, estimatedDays: "2-4 business days", active: true },
    { countryCode: "FR", countryName: "France", currencyDefault: "EUR", flatRateEurCents: 1090, flatRateChfCents: 1150, freeShippingThresholdEurCents: 20000, freeShippingThresholdChfCents: 21000, vatRatePercent: 20.0, estimatedDays: "3-5 business days", active: true },
    { countryCode: "IT", countryName: "Italy", currencyDefault: "EUR", flatRateEurCents: 1190, flatRateChfCents: 1250, freeShippingThresholdEurCents: 20000, freeShippingThresholdChfCents: 21000, vatRatePercent: 22.0, estimatedDays: "3-5 business days", active: true },
    { countryCode: "NL", countryName: "Netherlands", currencyDefault: "EUR", flatRateEurCents: 990, flatRateChfCents: 1050, freeShippingThresholdEurCents: 18000, freeShippingThresholdChfCents: 19000, vatRatePercent: 21.0, estimatedDays: "2-4 business days", active: true },
    { countryCode: "BE", countryName: "Belgium", currencyDefault: "EUR", flatRateEurCents: 990, flatRateChfCents: 1050, freeShippingThresholdEurCents: 18000, freeShippingThresholdChfCents: 19000, vatRatePercent: 21.0, estimatedDays: "2-4 business days", active: true },
    { countryCode: "DK", countryName: "Denmark", currencyDefault: "EUR", flatRateEurCents: 990, flatRateChfCents: 1050, freeShippingThresholdEurCents: 18000, freeShippingThresholdChfCents: 19000, vatRatePercent: 25.0, estimatedDays: "2-3 business days", active: true },
    { countryCode: "SE", countryName: "Sweden", currencyDefault: "EUR", flatRateEurCents: 1090, flatRateChfCents: 1150, freeShippingThresholdEurCents: 20000, freeShippingThresholdChfCents: 21000, vatRatePercent: 25.0, estimatedDays: "3-4 business days", active: true },
    { countryCode: "FI", countryName: "Finland", currencyDefault: "EUR", flatRateEurCents: 1290, flatRateChfCents: 1350, freeShippingThresholdEurCents: 22000, freeShippingThresholdChfCents: 23000, vatRatePercent: 25.5, estimatedDays: "3-5 business days", active: true },
    { countryCode: "ES", countryName: "Spain", currencyDefault: "EUR", flatRateEurCents: 1290, flatRateChfCents: 1350, freeShippingThresholdEurCents: 22000, freeShippingThresholdChfCents: 23000, vatRatePercent: 21.0, estimatedDays: "4-6 business days", active: true },
    { countryCode: "PL", countryName: "Poland", currencyDefault: "EUR", flatRateEurCents: 1090, flatRateChfCents: 1150, freeShippingThresholdEurCents: 20000, freeShippingThresholdChfCents: 21000, vatRatePercent: 23.0, estimatedDays: "3-5 business days", active: true },
  ];

  for (const s of shippingDefs) {
    await db
      .insert(shippingRatesTable)
      .values(s)
      .onConflictDoNothing({ target: shippingRatesTable.countryCode });
  }

  const promoDefs = [
    {
      code: "NORDIC10",
      discountType: "percentage",
      value: 10,
      valueChf: null,
      minSpendEurCents: 5000,
      minSpendChfCents: 5000,
      maxUsesTotal: 500,
      maxUsesPerCustomer: 2,
      active: true,
    },
    {
      code: "WELCOME15",
      discountType: "fixed_eur_chf",
      value: 1500,
      valueChf: 1500,
      minSpendEurCents: 12000,
      minSpendChfCents: 12000,
      maxUsesTotal: 250,
      maxUsesPerCustomer: 1,
      active: true,
    },
  ];

  for (const pr of promoDefs) {
    await db
      .insert(promoCodesTable)
      .values(pr)
      .onConflictDoNothing({ target: promoCodesTable.code });
  }

  console.log("Seed completed successfully.");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
