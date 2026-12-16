import { Router, type IRouter } from "express";
import { eq, desc, asc, and, ilike, or, sql } from "drizzle-orm";
import {
  db,
  auctionsTable,
  bidsTable,
  usersTable,
  walletBalancesTable,
  ledgerEntriesTable,
  notificationsTable,
  ordersTable,
  shillFlagsTable,
} from "@workspace/db";
import {
  GetMarketplaceSummaryResponse,
  ListAuctionsQueryParams,
  ListAuctionsResponse,
  CreateAuctionBody,
  CreateAuctionResponse,
  GetAuctionParams,
  GetAuctionResponse,
  UpdateAuctionParams,
  UpdateAuctionBody,
  UpdateAuctionResponse,
  CancelAuctionParams,
  CancelAuctionResponse,
  PlaceBidParams,
  PlaceBidBody,
  PlaceBidResponse,
} from "@workspace/api-zod";
import {
  requireAuth,
  maskUsername,
  getClientIp,
  createRateLimiter,
} from "../lib/security";
import { broadcastAuctionEvent } from "../lib/ws";

const router: IRouter = Router();
const bidRateLimit = createRateLimiter("bid", 30, 60_000);
const ANTI_SNIPE_WINDOW_MS = 2 * 60 * 1000;

function computeMinNextBid(
  startingPriceCents: number,
  currentPriceCents: number,
  bidCount: number,
): number {
  if (bidCount === 0) {
    return startingPriceCents;
  }
  const minFivePercent = Math.ceil(currentPriceCents * 1.05);
  return Math.max(currentPriceCents + 100, minFivePercent);
}

async function buildAuctionDetail(auctionId: number, viewerId: number | null, viewerRole: string | null) {
  const rows = await db
    .select({
      auction: auctionsTable,
      sellerUsername: usersTable.username,
      sellerVerified: usersTable.sellerVerified,
    })
    .from(auctionsTable)
    .innerJoin(usersTable, eq(auctionsTable.sellerId, usersTable.id))
    .where(eq(auctionsTable.id, auctionId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const { auction, sellerUsername, sellerVerified } = row;

  const bidRows = await db
    .select({
      bid: bidsTable,
      bidderUsername: usersTable.username,
    })
    .from(bidsTable)
    .innerJoin(usersTable, eq(bidsTable.bidderId, usersTable.id))
    .where(eq(bidsTable.auctionId, auction.id))
    .orderBy(desc(bidsTable.amountCents), desc(bidsTable.createdAt));

  let winnerMaskedUsername: string | null = null;
  if (auction.status === "settled_sold" && auction.highestBidderId) {
    const winBid = bidRows.find((b) => b.bid.bidderId === auction.highestBidderId);
    winnerMaskedUsername = winBid ? maskUsername(winBid.bidderUsername) : null;
  }

  let orderId: number | null = null;
  if (auction.status === "settled_sold") {
    const [ord] = await db
      .select({ id: ordersTable.id })
      .from(ordersTable)
      .where(eq(ordersTable.auctionId, auction.id))
      .limit(1);
    orderId = ord?.id ?? null;
  }

  const hasReserve = auction.reservePriceCents !== null;
  const reserveMet =
    auction.bidCount > 0 &&
    (auction.reservePriceCents === null ||
      auction.currentPriceCents >= auction.reservePriceCents);

  const isSellerOrAdmin =
    viewerId !== null && (viewerId === auction.sellerId || viewerRole === "admin");

  const isHighestBidder =
    viewerId !== null &&
    auction.highestBidderId === viewerId &&
    auction.bidCount > 0;

  return {
    id: auction.id,
    sellerId: auction.sellerId,
    sellerUsername,
    sellerVerified,
    title: auction.title,
    description: auction.description,
    category: auction.category,
    condition: auction.condition,
    imageUrls: auction.imageUrls,
    startingPriceCents: auction.startingPriceCents,
    currentPriceCents: auction.currentPriceCents,
    minNextBidCents: computeMinNextBid(
      auction.startingPriceCents,
      auction.currentPriceCents,
      auction.bidCount,
    ),
    bidCount: auction.bidCount,
    reserveMet,
    hasReserve,
    reservePriceCents: isSellerOrAdmin ? auction.reservePriceCents : null,
    status: auction.status as "live" | "settled_sold" | "settled_unsold" | "cancelled",
    winnerMaskedUsername,
    orderId,
    endsAt: auction.endsAt,
    extendedCount: auction.extendedCount,
    canEdit: isSellerOrAdmin && auction.bidCount === 0 && auction.status === "live",
    isHighestBidder,
    currentUserHoldCents:
      isHighestBidder && auction.status === "live" ? auction.currentPriceCents : 0,
    serverTime: new Date(),
    bids: bidRows.map(({ bid, bidderUsername }) => ({
      id: bid.id,
      maskedUsername: maskUsername(bidderUsername),
      amountCents: bid.amountCents,
      isCurrentUser: viewerId !== null && bid.bidderId === viewerId,
      triggeredAntiSniping: bid.triggeredAntiSniping,
      createdAt: bid.createdAt,
    })),
    createdAt: auction.createdAt,
  };
}

router.get("/marketplace/summary", async (_req, res): Promise<void> => {
  const allAuctions = await db.select().from(auctionsTable);
  const now = Date.now();
  const soonThreshold = now + 60 * 60 * 1000;

  const liveAuctions = allAuctions.filter((a) => a.status === "live");
  const endingSoonCount = liveAuctions.filter(
    (a) => a.endsAt.getTime() > now && a.endsAt.getTime() <= soonThreshold,
  ).length;
  const totalBidsCount = allAuctions.reduce((sum, a) => sum + a.bidCount, 0);
  const activeVolumeCents = liveAuctions.reduce(
    (sum, a) => sum + (a.bidCount > 0 ? a.currentPriceCents : 0),
    0,
  );

  const sellers = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.sellerVerified, true));

  const catMap = new Map<string, number>();
  for (const a of liveAuctions) {
    catMap.set(a.category, (catMap.get(a.category) ?? 0) + 1);
  }
  const categoryCounts = Array.from(catMap.entries()).map(([category, count]) => ({
    category,
    count,
  }));

  res.json(
    GetMarketplaceSummaryResponse.parse({
      activeAuctionsCount: liveAuctions.length,
      endingSoonCount,
      totalBidsCount,
      activeVolumeCents,
      verifiedSellersCount: sellers.length,
      serverTime: new Date(),
      categoryCounts,
    }),
  );
});

router.get("/auctions", async (req, res): Promise<void> => {
  const query = ListAuctionsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid query parameters" });
    return;
  }

  const conditions = [];
  if (query.data.category && query.data.category !== "all") {
    conditions.push(eq(auctionsTable.category, query.data.category));
  }
  if (query.data.status && query.data.status !== "all") {
    conditions.push(eq(auctionsTable.status, query.data.status));
  }
  if (query.data.sellerId) {
    conditions.push(eq(auctionsTable.sellerId, query.data.sellerId));
  }
  if (query.data.search && query.data.search.trim().length > 0) {
    const q = `%${query.data.search.trim()}%`;
    conditions.push(
      or(ilike(auctionsTable.title, q), ilike(auctionsTable.description, q)),
    );
  }

  const orderBy =
    query.data.sort === "price_desc"
      ? desc(auctionsTable.currentPriceCents)
      : query.data.sort === "price_asc"
        ? asc(auctionsTable.currentPriceCents)
        : query.data.sort === "most_bids"
          ? desc(auctionsTable.bidCount)
          : asc(auctionsTable.endsAt);

  const rows = await db
    .select({
      auction: auctionsTable,
      sellerUsername: usersTable.username,
      sellerVerified: usersTable.sellerVerified,
    })
    .from(auctionsTable)
    .innerJoin(usersTable, eq(auctionsTable.sellerId, usersTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(orderBy);

  const list = rows.map(({ auction, sellerUsername, sellerVerified }) => ({
    id: auction.id,
    sellerId: auction.sellerId,
    sellerUsername,
    sellerVerified,
    title: auction.title,
    category: auction.category,
    condition: auction.condition,
    primaryImageUrl: auction.imageUrls[0] ?? "/images/watch.png",
    startingPriceCents: auction.startingPriceCents,
    currentPriceCents: auction.currentPriceCents,
    bidCount: auction.bidCount,
    reserveMet:
      auction.bidCount > 0 &&
      (auction.reservePriceCents === null ||
        auction.currentPriceCents >= auction.reservePriceCents),
    hasReserve: auction.reservePriceCents !== null,
    status: auction.status as "live" | "settled_sold" | "settled_unsold" | "cancelled",
    endsAt: auction.endsAt,
    extendedCount: auction.extendedCount,
    createdAt: auction.createdAt,
  }));

  res.json(ListAuctionsResponse.parse(list));
});

router.post("/auctions", requireAuth, async (req, res): Promise<void> => {
  const user = req.currentUser!;
  if (!user.sellerVerified && user.role !== "admin") {
    res.status(403).json({
      error: "Complete Stripe Connect seller identity verification before listing items.",
      code: "SELLER_VERIFICATION_REQUIRED",
    });
    return;
  }

  const parsed = CreateAuctionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid listing input" });
    return;
  }

  const endsAt = new Date(parsed.data.endsAt);
  if (endsAt.getTime() <= Date.now() + 60_000) {
    res.status(400).json({ error: "Auction end time must be at least 1 minute in the future" });
    return;
  }

  if (
    parsed.data.reservePriceCents !== null &&
    parsed.data.reservePriceCents !== undefined &&
    parsed.data.reservePriceCents < parsed.data.startingPriceCents
  ) {
    res.status(400).json({ error: "Hidden reserve price must be at least the starting price" });
    return;
  }

  const [created] = await db
    .insert(auctionsTable)
    .values({
      sellerId: user.id,
      title: parsed.data.title.trim(),
      description: parsed.data.description.trim(),
      category: parsed.data.category,
      condition: parsed.data.condition,
      imageUrls: parsed.data.imageUrls,
      startingPriceCents: parsed.data.startingPriceCents,
      reservePriceCents: parsed.data.reservePriceCents ?? null,
      currentPriceCents: parsed.data.startingPriceCents,
      status: "live",
      endsAt,
    })
    .returning();

  const detail = await buildAuctionDetail(created.id, user.id, user.role);
  res.status(201).json(CreateAuctionResponse.parse(detail));
});

router.get("/auctions/:id", async (req, res): Promise<void> => {
  const params = GetAuctionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid auction id" });
    return;
  }

  const detail = await buildAuctionDetail(
    params.data.id,
    req.currentUser?.id ?? null,
    req.currentUser?.role ?? null,
  );
  if (!detail) {
    res.status(404).json({ error: "Auction not found" });
    return;
  }

  res.json(GetAuctionResponse.parse(detail));
});

router.patch("/auctions/:id", requireAuth, async (req, res): Promise<void> => {
  const params = UpdateAuctionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid auction id" });
    return;
  }
  const parsed = UpdateAuctionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid update input" });
    return;
  }

  const user = req.currentUser!;
  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, params.data.id))
    .limit(1);

  if (!auction) {
    res.status(404).json({ error: "Auction not found" });
    return;
  }
  if (auction.sellerId !== user.id && user.role !== "admin") {
    res.status(403).json({ error: "Not authorized to edit this listing" });
    return;
  }
  if (auction.bidCount > 0 || auction.status !== "live") {
    res.status(400).json({ error: "Listings can only be edited before the first bid is placed" });
    return;
  }

  const updates: Partial<typeof auctionsTable.$inferInsert> = {};
  if (parsed.data.title !== undefined) updates.title = parsed.data.title.trim();
  if (parsed.data.description !== undefined)
    updates.description = parsed.data.description.trim();
  if (parsed.data.category !== undefined) updates.category = parsed.data.category;
  if (parsed.data.condition !== undefined) updates.condition = parsed.data.condition;
  if (parsed.data.imageUrls !== undefined) updates.imageUrls = parsed.data.imageUrls;
  if (parsed.data.startingPriceCents !== undefined) {
    updates.startingPriceCents = parsed.data.startingPriceCents;
    updates.currentPriceCents = parsed.data.startingPriceCents;
  }
  if (parsed.data.reservePriceCents !== undefined) {
    updates.reservePriceCents = parsed.data.reservePriceCents;
  }
  if (parsed.data.endsAt !== undefined) {
    updates.endsAt = new Date(parsed.data.endsAt);
  }

  await db
    .update(auctionsTable)
    .set(updates)
    .where(eq(auctionsTable.id, auction.id));

  const detail = await buildAuctionDetail(auction.id, user.id, user.role);
  res.json(UpdateAuctionResponse.parse(detail));
});

router.delete("/auctions/:id", requireAuth, async (req, res): Promise<void> => {
  const params = CancelAuctionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid auction id" });
    return;
  }

  const user = req.currentUser!;
  const [auction] = await db
    .select()
    .from(auctionsTable)
    .where(eq(auctionsTable.id, params.data.id))
    .limit(1);

  if (!auction) {
    res.status(404).json({ error: "Auction not found" });
    return;
  }
  if (auction.sellerId !== user.id && user.role !== "admin") {
    res.status(403).json({ error: "Not authorized to cancel this listing" });
    return;
  }
  if (auction.bidCount > 0) {
    res.status(400).json({ error: "Cannot cancel an auction once bids have been placed" });
    return;
  }

  await db
    .update(auctionsTable)
    .set({ status: "cancelled" })
    .where(eq(auctionsTable.id, auction.id));

  res.json(CancelAuctionResponse.parse({ message: "Auction cancelled" }));
});

router.post(
  "/auctions/:id/bids",
  requireAuth,
  bidRateLimit,
  async (req, res): Promise<void> => {
    const params = PlaceBidParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Invalid auction id" });
      return;
    }

    const parsed = PlaceBidBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid bid input" });
      return;
    }

    const bidder = req.currentUser!;
    const { amountCents, idempotencyKey } = parsed.data;
    const ip = getClientIp(req);

    type TxResult =
      | { ok: false; status: number; error: string; code?: string }
      | {
          ok: true;
          bidRow: typeof bidsTable.$inferSelect;
          currentPriceCents: number;
          minNextBidCents: number;
          reserveMet: boolean;
          endsAt: Date;
          extendedByAntiSniping: boolean;
          wallet: {
            availableCents: number;
            heldCents: number;
            totalCents: number;
            escrowCents: number;
            sellerPayoutsCents: number;
          };
        };

    const result: TxResult = await db.transaction(async (tx) => {
      // Idempotency check
      const [existingBid] = await tx
        .select()
        .from(bidsTable)
        .where(eq(bidsTable.idempotencyKey, idempotencyKey))
        .limit(1);

      // Lock auction row atomically
      const lockedAuctionRes = await tx.execute(
        sql`SELECT * FROM auctions WHERE id = ${params.data.id} FOR UPDATE`,
      );
      const auction = lockedAuctionRes.rows[0] as
        | {
            id: number;
            seller_id: number;
            title: string;
            starting_price_cents: number;
            reserve_price_cents: number | null;
            current_price_cents: number;
            highest_bidder_id: number | null;
            bid_count: number;
            status: string;
            ends_at: Date;
            extended_count: number;
          }
        | undefined;

      if (!auction) {
        return { ok: false, status: 404, error: "Auction not found" };
      }

      if (existingBid) {
        const [wb] = await tx
          .select()
          .from(walletBalancesTable)
          .where(eq(walletBalancesTable.userId, bidder.id));
        const avail = wb?.availableCents ?? 0;
        const held = wb?.heldCents ?? 0;
        return {
          ok: true,
          bidRow: existingBid,
          currentPriceCents: auction.current_price_cents,
          minNextBidCents: computeMinNextBid(
            auction.starting_price_cents,
            auction.current_price_cents,
            auction.bid_count,
          ),
          reserveMet:
            auction.reserve_price_cents === null ||
            auction.current_price_cents >= auction.reserve_price_cents,
          endsAt: new Date(auction.ends_at),
          extendedByAntiSniping: existingBid.triggeredAntiSniping,
          wallet: {
            availableCents: avail,
            heldCents: held,
            totalCents: avail + held,
            escrowCents: wb?.escrowCents ?? 0,
            sellerPayoutsCents: wb?.sellerPayoutsCents ?? 0,
          },
        };
      }

      if (auction.status !== "live") {
        return { ok: false, status: 400, error: "This auction is no longer live" };
      }

      const now = new Date();
      const endsAtDate = new Date(auction.ends_at);
      if (endsAtDate.getTime() <= now.getTime()) {
        return { ok: false, status: 400, error: "Auction has ended" };
      }

      if (auction.seller_id === bidder.id) {
        return {
          ok: false,
          status: 400,
          error: "Sellers cannot bid on their own items",
          code: "SELF_BID_FORBIDDEN",
        };
      }

      const minRequired = computeMinNextBid(
        auction.starting_price_cents,
        auction.current_price_cents,
        auction.bid_count,
      );

      if (amountCents < minRequired) {
        return {
          ok: false,
          status: 409,
          error: `Minimum bid is $${(minRequired / 100).toFixed(2)} (at least 5% above current bid)`,
          code: "BID_TOO_LOW",
        };
      }

      // Ensure wallet row exists and lock in deterministic user_id order to prevent deadlocks
      await tx
        .insert(walletBalancesTable)
        .values({ userId: bidder.id })
        .onConflictDoNothing();

      const prevBidderId = auction.highest_bidder_id;
      const isRaisingOwnBid =
        prevBidderId === bidder.id && auction.bid_count > 0;
      const holdDelta = isRaisingOwnBid
        ? amountCents - auction.current_price_cents
        : amountCents;

      const userIdsToLock = Array.from(
        new Set(
          [bidder.id, ...(prevBidderId ? [prevBidderId] : [])].sort(
            (a, b) => a - b,
          ),
        ),
      );
      for (const uid of userIdsToLock) {
        await tx.execute(
          sql`SELECT * FROM wallet_balances WHERE user_id = ${uid} FOR UPDATE`,
        );
      }

      const [bidderWallet] = await tx
        .select()
        .from(walletBalancesTable)
        .where(eq(walletBalancesTable.userId, bidder.id));

      if (!bidderWallet || bidderWallet.availableCents < holdDelta) {
        return {
          ok: false,
          status: 400,
          error: `Insufficient available credits. You need $${(holdDelta / 100).toFixed(2)} available to place this bid.`,
          code: "INSUFFICIENT_CREDITS",
        };
      }

      // Release previous bidder's hold if another user was outbid
      if (prevBidderId && !isRaisingOwnBid && auction.bid_count > 0) {
        const prevHold = auction.current_price_cents;
        await tx
          .update(walletBalancesTable)
          .set({
            heldCents: sql`GREATEST(0, ${walletBalancesTable.heldCents} - ${prevHold})`,
            availableCents: sql`${walletBalancesTable.availableCents} + ${prevHold}`,
          })
          .where(eq(walletBalancesTable.userId, prevBidderId));

        await tx.insert(ledgerEntriesTable).values({
          userId: prevBidderId,
          entryType: "bid_release",
          debitAccount: `user:${prevBidderId}:held`,
          creditAccount: `user:${prevBidderId}:available`,
          amountCents: prevHold,
          auctionId: auction.id,
          idempotencyKey: `release-${idempotencyKey}`,
          description: `Outbid on "${auction.title}" — credit hold released`,
        });

        await tx.insert(notificationsTable).values({
          userId: prevBidderId,
          type: "outbid",
          title: "You were outbid",
          message: `New high bid of $${(amountCents / 100).toFixed(2)} on "${auction.title}". Your $${(prevHold / 100).toFixed(2)} hold was released.`,
          auctionId: auction.id,
          emailDispatched: true,
        });
      }

      // Hold new bidder's credits
      const [updatedWallet] = await tx
        .update(walletBalancesTable)
        .set({
          availableCents: sql`${walletBalancesTable.availableCents} - ${holdDelta}`,
          heldCents: sql`${walletBalancesTable.heldCents} + ${holdDelta}`,
        })
        .where(eq(walletBalancesTable.userId, bidder.id))
        .returning();

      await tx.insert(ledgerEntriesTable).values({
        userId: bidder.id,
        entryType: "bid_hold",
        debitAccount: `user:${bidder.id}:available`,
        creditAccount: `user:${bidder.id}:held`,
        amountCents: holdDelta,
        auctionId: auction.id,
        idempotencyKey: `hold-${idempotencyKey}`,
        description: `Bid hold on "${auction.title}"`,
      });

      // Anti-sniping rule: bid in final 2 minutes resets countdown to 2 minutes
      let newEndsAt = endsAtDate;
      let extendedByAntiSniping = false;
      if (endsAtDate.getTime() - now.getTime() <= ANTI_SNIPE_WINDOW_MS) {
        newEndsAt = new Date(now.getTime() + ANTI_SNIPE_WINDOW_MS);
        extendedByAntiSniping = true;
      }

      const newBidCount = auction.bid_count + 1;
      await tx
        .update(auctionsTable)
        .set({
          currentPriceCents: amountCents,
          highestBidderId: bidder.id,
          bidCount: newBidCount,
          endsAt: newEndsAt,
          extendedCount: extendedByAntiSniping
            ? auction.extended_count + 1
            : auction.extended_count,
        })
        .where(eq(auctionsTable.id, auction.id));

      const [bidRow] = await tx
        .insert(bidsTable)
        .values({
          auctionId: auction.id,
          bidderId: bidder.id,
          amountCents,
          idempotencyKey,
          ipAddress: ip,
          triggeredAntiSniping: extendedByAntiSniping,
        })
        .returning();

      // Automated shill-bidding detection: flag if bidder shares IP with seller
      const [seller] = await tx
        .select({ lastIp: usersTable.lastIp })
        .from(usersTable)
        .where(eq(usersTable.id, auction.seller_id));

      if (seller?.lastIp && seller.lastIp === ip && ip !== "127.0.0.1") {
        const existingFlag = await tx
          .select({ id: shillFlagsTable.id })
          .from(shillFlagsTable)
          .where(
            and(
              eq(shillFlagsTable.auctionId, auction.id),
              eq(shillFlagsTable.suspectUserId, bidder.id),
            ),
          )
          .limit(1);

        if (existingFlag.length === 0) {
          await tx.insert(shillFlagsTable).values({
            auctionId: auction.id,
            suspectUserId: bidder.id,
            reason: `Bidder IP (${ip}) matches seller account's recorded IP address.`,
            severity: "high",
            status: "open",
          });
        }
      }

      const reserveMet =
        auction.reserve_price_cents === null ||
        amountCents >= auction.reserve_price_cents;

      return {
        ok: true,
        bidRow,
        currentPriceCents: amountCents,
        minNextBidCents: computeMinNextBid(
          auction.starting_price_cents,
          amountCents,
          newBidCount,
        ),
        reserveMet,
        endsAt: newEndsAt,
        extendedByAntiSniping,
        wallet: {
          availableCents: updatedWallet.availableCents,
          heldCents: updatedWallet.heldCents,
          totalCents: updatedWallet.availableCents + updatedWallet.heldCents,
          escrowCents: updatedWallet.escrowCents,
          sellerPayoutsCents: updatedWallet.sellerPayoutsCents,
        },
      };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code ?? null });
      return;
    }

    const bidItem = {
      id: result.bidRow.id,
      maskedUsername: maskUsername(bidder.username),
      amountCents: result.bidRow.amountCents,
      isCurrentUser: true,
      triggeredAntiSniping: result.bidRow.triggeredAntiSniping,
      createdAt: result.bidRow.createdAt,
    };

    const serverTime = new Date();

    // Broadcast live WebSocket update to all connected bidders within milliseconds
    broadcastAuctionEvent(params.data.id, {
      type: "bid_placed",
      auctionId: params.data.id,
      currentPriceCents: result.currentPriceCents,
      minNextBidCents: result.minNextBidCents,
      reserveMet: result.reserveMet,
      endsAt: result.endsAt.toISOString(),
      extendedByAntiSniping: result.extendedByAntiSniping,
      bid: {
        ...bidItem,
        isCurrentUser: false,
        createdAt: result.bidRow.createdAt.toISOString(),
      },
      serverTime: serverTime.toISOString(),
    });

    res.status(201).json(
      PlaceBidResponse.parse({
        bid: bidItem,
        currentPriceCents: result.currentPriceCents,
        minNextBidCents: result.minNextBidCents,
        reserveMet: result.reserveMet,
        endsAt: result.endsAt,
        extendedByAntiSniping: result.extendedByAntiSniping,
        serverTime,
        wallet: result.wallet,
      }),
    );
  },
);

export default router;
