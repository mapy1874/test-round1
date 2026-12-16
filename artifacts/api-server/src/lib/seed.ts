import { count } from "drizzle-orm";
import {
  db,
  usersTable,
  walletBalancesTable,
  ledgerEntriesTable,
  auctionsTable,
  bidsTable,
  ordersTable,
  notificationsTable,
  shillFlagsTable,
  adminAuditLogsTable,
} from "@workspace/db";
import { hashPassword } from "./security";
import { logger } from "./logger";

export async function seedDatabaseIfEmpty(): Promise<void> {
  const [{ value }] = await db.select({ value: count() }).from(usersTable);
  if (value > 0) {
    return;
  }

  logger.info("Seeding BidPulse initial collectibles marketplace data...");
  const defaultHash = hashPassword("Password123!");

  const [buyer, seller, admin, maya, kenji] = await db
    .insert(usersTable)
    .values([
      {
        email: "buyer@bidpulse.io",
        username: "alex_collector",
        fullName: "Alex Mercer",
        passwordHash: defaultHash,
        dateOfBirth: "1992-04-15",
        role: "buyer",
        emailVerified: true,
        sellerVerified: false,
        lastIp: "198.51.100.14",
      },
      {
        email: "seller@bidpulse.io",
        username: "vault_curators",
        fullName: "Elena Vance",
        passwordHash: defaultHash,
        dateOfBirth: "1987-09-22",
        role: "seller",
        emailVerified: true,
        sellerVerified: true,
        sellerConnectId: "acct_1BidPulseVerified01",
        sellerLegalName: "Vault Curators LLC",
        sellerBusinessType: "business",
        sellerCountry: "US",
        sellerPayoutBankLast4: "4821",
        lastIp: "203.0.113.42",
      },
      {
        email: "admin@bidpulse.io",
        username: "ops_warden",
        fullName: "Marcus Sterling",
        passwordHash: defaultHash,
        dateOfBirth: "1984-01-10",
        role: "admin",
        emailVerified: true,
        sellerVerified: true,
        sellerConnectId: "acct_1BidPulseAdmin01",
        lastIp: "192.0.2.10",
      },
      {
        email: "maya@bidpulse.io",
        username: "maya_chronos",
        fullName: "Maya Lin",
        passwordHash: defaultHash,
        dateOfBirth: "1990-07-03",
        role: "buyer",
        emailVerified: true,
        lastIp: "198.51.100.88",
      },
      {
        email: "kenji@bidpulse.io",
        username: "kenji_slabs",
        fullName: "Kenji Sato",
        passwordHash: defaultHash,
        dateOfBirth: "1994-11-19",
        role: "buyer",
        emailVerified: true,
        lastIp: "203.0.113.42", // deliberately shares IP with seller for shill-bidding demo flag
      },
    ])
    .returning();

  // Initialize wallets
  await db.insert(walletBalancesTable).values([
    {
      userId: buyer.id,
      availableCents: 1250000, // $12,500.00
      heldCents: 168000, // $1,680.00 held on active bid
      escrowCents: 94000, // $940.00 in active escrow order
      sellerPayoutsCents: 0,
    },
    {
      userId: seller.id,
      availableCents: 340000,
      heldCents: 0,
      escrowCents: 0,
      sellerPayoutsCents: 340000,
    },
    {
      userId: admin.id,
      availableCents: 500000,
      heldCents: 0,
      escrowCents: 0,
      sellerPayoutsCents: 0,
    },
    {
      userId: maya.id,
      availableCents: 2400000,
      heldCents: 485000,
      escrowCents: 0,
      sellerPayoutsCents: 0,
    },
    {
      userId: kenji.id,
      availableCents: 1500000,
      heldCents: 315000,
      escrowCents: 0,
      sellerPayoutsCents: 0,
    },
  ]);

  const now = Date.now();
  const min = 60 * 1000;
  const hr = 60 * min;

  // Seed 6 live auctions + 2 settled auctions
  const [a1, a2, a3, a4, a5, a6, aSettled, aDisputed] = await db
    .insert(auctionsTable)
    .values([
      {
        sellerId: seller.id,
        title: "1969 Stainless Steel Mechanical Chronograph — Ref. 6239",
        description:
          "Unpolished 37mm stainless steel case with original radial brushed dial, pump pushers, and manual-wind column-wheel caliber. Accompanied by archive extract and recent watchmaker timing certificate (+2s/day).",
        category: "Watches",
        condition: "Collector Grade — Original Dial",
        imageUrls: ["/images/watch.png"],
        startingPriceCents: 350000,
        reservePriceCents: 450000,
        currentPriceCents: 485000,
        highestBidderId: maya.id,
        bidCount: 4,
        status: "live",
        endsAt: new Date(now + 4 * min + 30 * 1000), // ending soon for live countdown + anti-sniping demo!
        extendedCount: 1,
      },
      {
        sellerId: seller.id,
        title: "1999 First Edition Holographic Dragon — PSA 9 Mint",
        description:
          "Razor-sharp corners, deep holo foil luster with zero print lines, freshly encapsulated in archival PSA 9 holder. Population report verified.",
        category: "Trading Cards",
        condition: "PSA 9 Mint",
        imageUrls: ["/images/card.png"],
        startingPriceCents: 120000,
        reservePriceCents: 160000,
        currentPriceCents: 168000,
        highestBidderId: buyer.id,
        bidCount: 3,
        status: "live",
        endsAt: new Date(now + 22 * min),
        extendedCount: 0,
      },
      {
        sellerId: seller.id,
        title: "1985 Deadstock High-Top Leather Court Sneaker — US 10.5",
        description:
          "Original 1985 release in unworn condition with factory hangtag, original box, and intact ankle collar foam. Authenticated via multi-point UV & stitch inspection.",
        category: "Sneakers",
        condition: "Deadstock — Original Box",
        imageUrls: ["/images/sneaker.png"],
        startingPriceCents: 220000,
        reservePriceCents: 350000,
        currentPriceCents: 315000,
        highestBidderId: kenji.id,
        bidCount: 3,
        status: "live",
        endsAt: new Date(now + 2 * hr + 15 * min),
        extendedCount: 0,
      },
      {
        sellerId: seller.id,
        title: "1959 Blue Note Mono First Pressing — Deep Groove 180g Vinyl",
        description:
          "True West 63rd St. address label, Plastylite 'ear' in deadwax, RVG hand-etched matrix. Laminated jacket grades NM-, playback tested ultrasonic clean.",
        category: "Vinyl & Music",
        condition: "NM- / NM-",
        imageUrls: ["/images/vinyl.png"],
        startingPriceCents: 45000,
        reservePriceCents: 60000,
        currentPriceCents: 45000,
        highestBidderId: null,
        bidCount: 0,
        status: "live",
        endsAt: new Date(now + 5 * hr),
        extendedCount: 0,
      },
      {
        sellerId: seller.id,
        title: "1964 Silver Chrome 35mm Rangefinder + 50mm f/2 Rigid Lens",
        description:
          "Double-stroke advance, bright 0.72x viewfinder patch with crisp framelines, CLA completed last quarter. Includes original leather half-case.",
        category: "Cameras",
        condition: "Excellent++ — CLA Verified",
        imageUrls: ["/images/camera.png"],
        startingPriceCents: 185000,
        reservePriceCents: 210000,
        currentPriceCents: 185000,
        highestBidderId: null,
        bidCount: 0,
        status: "live",
        endsAt: new Date(now + 9 * hr),
        extendedCount: 0,
      },
      {
        sellerId: seller.id,
        title: "1962 Golden-Age Sci-Fi #1 Key Issue — CGC 8.5 White Pages",
        description:
          "Iconic first appearance cover with vibrant inks, tight spine staples, and pristine off-white to white pages. Unrestored Universal Blue Label.",
        category: "Comics",
        condition: "CGC 8.5 VF+",
        imageUrls: ["/images/comic.png"],
        startingPriceCents: 95000,
        reservePriceCents: 120000,
        currentPriceCents: 95000,
        highestBidderId: null,
        bidCount: 0,
        status: "live",
        endsAt: new Date(now + 18 * hr),
        extendedCount: 0,
      },
      {
        sellerId: seller.id,
        title: "1972 Studio Monitor Reel-to-Reel Master Tape Copy",
        description:
          "Archival 15 IPS 2-track master transfer in original studio box with engineer track sheet.",
        category: "Vinyl & Music",
        condition: "Archival Mint",
        imageUrls: ["/images/vinyl.png"],
        startingPriceCents: 70000,
        reservePriceCents: 80000,
        currentPriceCents: 94000,
        highestBidderId: buyer.id,
        bidCount: 3,
        status: "settled_sold",
        endsAt: new Date(now - 6 * hr),
        extendedCount: 0,
      },
      {
        sellerId: seller.id,
        title: "1996 Japanese Promo Foil Card — BGS 9.5 Gem Mint",
        description:
          "Quad 9.5 subgrades, sealed in BGS acrylic slab with silver label.",
        category: "Trading Cards",
        condition: "BGS 9.5 Gem Mint",
        imageUrls: ["/images/card.png"],
        startingPriceCents: 110000,
        reservePriceCents: 130000,
        currentPriceCents: 145000,
        highestBidderId: maya.id,
        bidCount: 4,
        status: "settled_sold",
        endsAt: new Date(now - 72 * hr),
        extendedCount: 0,
      },
    ])
    .returning();

  // Seed bids
  await db.insert(bidsTable).values([
    {
      auctionId: a1.id,
      bidderId: buyer.id,
      amountCents: 350000,
      idempotencyKey: "seed-bid-a1-1",
      ipAddress: "198.51.100.14",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 50 * min),
    },
    {
      auctionId: a1.id,
      bidderId: kenji.id,
      amountCents: 390000,
      idempotencyKey: "seed-bid-a1-2",
      ipAddress: "203.0.113.42",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 34 * min),
    },
    {
      auctionId: a1.id,
      bidderId: buyer.id,
      amountCents: 440000,
      idempotencyKey: "seed-bid-a1-3",
      ipAddress: "198.51.100.14",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 18 * min),
    },
    {
      auctionId: a1.id,
      bidderId: maya.id,
      amountCents: 485000,
      idempotencyKey: "seed-bid-a1-4",
      ipAddress: "198.51.100.88",
      triggeredAntiSniping: true,
      createdAt: new Date(now - 5 * min),
    },
    {
      auctionId: a2.id,
      bidderId: maya.id,
      amountCents: 120000,
      idempotencyKey: "seed-bid-a2-1",
      ipAddress: "198.51.100.88",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 40 * min),
    },
    {
      auctionId: a2.id,
      bidderId: kenji.id,
      amountCents: 145000,
      idempotencyKey: "seed-bid-a2-2",
      ipAddress: "203.0.113.42",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 25 * min),
    },
    {
      auctionId: a2.id,
      bidderId: buyer.id,
      amountCents: 168000,
      idempotencyKey: "seed-bid-a2-3",
      ipAddress: "198.51.100.14",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 11 * min),
    },
    {
      auctionId: a3.id,
      bidderId: buyer.id,
      amountCents: 220000,
      idempotencyKey: "seed-bid-a3-1",
      ipAddress: "198.51.100.14",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 90 * min),
    },
    {
      auctionId: a3.id,
      bidderId: maya.id,
      amountCents: 275000,
      idempotencyKey: "seed-bid-a3-2",
      ipAddress: "198.51.100.88",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 45 * min),
    },
    {
      auctionId: a3.id,
      bidderId: kenji.id,
      amountCents: 315000,
      idempotencyKey: "seed-bid-a3-3",
      ipAddress: "203.0.113.42",
      triggeredAntiSniping: false,
      createdAt: new Date(now - 15 * min),
    },
  ]);

  // Seed double-entry ledger for buyer
  await db.insert(ledgerEntriesTable).values([
    {
      userId: buyer.id,
      entryType: "credit_purchase",
      debitAccount: "stripe:checkout",
      creditAccount: `user:${buyer.id}:available`,
      amountCents: 1512000,
      idempotencyKey: "seed-purchase-buyer-1",
      description: "Prepaid credit deposit via Stripe Checkout",
      createdAt: new Date(now - 24 * hr),
    },
    {
      userId: buyer.id,
      entryType: "bid_hold",
      debitAccount: `user:${buyer.id}:available`,
      creditAccount: `user:${buyer.id}:held`,
      amountCents: 168000,
      auctionId: a2.id,
      idempotencyKey: "seed-hold-buyer-a2",
      description: `Active bid hold on "${a2.title}"`,
      createdAt: new Date(now - 11 * min),
    },
    {
      userId: buyer.id,
      entryType: "escrow_capture",
      debitAccount: `user:${buyer.id}:held`,
      creditAccount: "order:1:escrow",
      amountCents: 94000,
      auctionId: aSettled.id,
      idempotencyKey: "seed-escrow-buyer-1",
      description: `Winning bid captured into escrow for "${aSettled.title}"`,
      createdAt: new Date(now - 6 * hr),
    },
  ]);

  // Seed orders (1 escrow_held for buyer, 1 disputed for admin console)
  const [ord1, ord2] = await db
    .insert(ordersTable)
    .values([
      {
        auctionId: aSettled.id,
        buyerId: buyer.id,
        sellerId: seller.id,
        finalPriceCents: 94000,
        platformFeeCents: 7520,
        sellerPayoutCents: 86480,
        status: "escrow_held",
        shipByAt: new Date(now + 4 * 24 * hr),
      },
      {
        auctionId: aDisputed.id,
        buyerId: maya.id,
        sellerId: seller.id,
        finalPriceCents: 145000,
        platformFeeCents: 11600,
        sellerPayoutCents: 133400,
        status: "disputed",
        carrier: "FedEx Priority Overnight",
        trackingNumber: "FX794620194821",
        shippedAt: new Date(now - 48 * hr),
        shipByAt: new Date(now + 2 * 24 * hr),
        shippingAddressJson: JSON.stringify({
          recipientName: "Maya Lin",
          street: "420 Montgomery St, Suite 800",
          city: "San Francisco",
          state: "CA",
          postalCode: "94104",
          country: "US",
        }),
        disputeReason: "Slab case cracked in transit",
        disputeDetails:
          "Outer shipping box arrived crushed on the lower corner and the BGS acrylic holder has a hairline crack along the bottom edge.",
      },
    ])
    .returning();

  // Seed notifications
  await db.insert(notificationsTable).values([
    {
      userId: buyer.id,
      type: "outbid",
      title: "You were outbid",
      message: `Another collector bid $4,850.00 on "${a1.title}". Your $4,400.00 credit hold has been released.`,
      auctionId: a1.id,
      emailDispatched: true,
      isRead: false,
    },
    {
      userId: buyer.id,
      type: "won",
      title: "Auction won — submit shipping address",
      message: `You won "${aSettled.title}" for $940.00. Submit your shipping address so the seller can dispatch within 5 days.`,
      auctionId: aSettled.id,
      orderId: ord1.id,
      emailDispatched: true,
      isRead: false,
    },
    {
      userId: seller.id,
      type: "sold",
      title: "Collectible sold — ready to ship",
      message: `"${aSettled.title}" settled at $940.00. Funds are secured in escrow.`,
      auctionId: aSettled.id,
      orderId: ord1.id,
      emailDispatched: true,
      isRead: false,
    },
    {
      userId: admin.id,
      type: "dispute",
      title: "New escrow dispute opened",
      message: `Order #${ord2.id} has been frozen pending admin review.`,
      auctionId: aDisputed.id,
      orderId: ord2.id,
      emailDispatched: true,
      isRead: false,
    },
  ]);

  // Seed shill flag & admin audit log
  await db.insert(shillFlagsTable).values({
    auctionId: a3.id,
    suspectUserId: kenji.id,
    reason:
      "Bidder IP address (203.0.113.42) matches seller account's recent login IP on active listing.",
    severity: "high",
    status: "open",
  });

  await db.insert(adminAuditLogsTable).values({
    adminUserId: admin.id,
    adminUsername: admin.username,
    action: "reconciliation_verified",
    targetType: "ledger",
    targetId: "nightly-reconcile",
    details:
      "Nightly double-entry ledger reconciliation passed against Stripe balance with 0 cent variance.",
  });

  logger.info("BidPulse seed complete.");
}
