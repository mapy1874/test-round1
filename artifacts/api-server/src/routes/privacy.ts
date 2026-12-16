import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, cookieConsentsTable } from "@workspace/db";
import { SaveCookieConsentBody } from "@workspace/api-zod";
import { optionalAuth } from "../middlewares/auth";
import { getOrCreateGuestToken } from "../lib/cart-helpers";
import { CONSENT_COOKIE, baseCookieOptions } from "../lib/security";

const router: IRouter = Router();

router.get("/privacy/consent", optionalAuth, async (req, res) => {
  const subjectKey = req.authUser?.id ?? req.cookies?.[CONSENT_COOKIE];
  if (!subjectKey) {
    res.json({
      decided: false,
      essential: true,
      analytics: false,
      marketing: false,
      updatedAt: null,
    });
    return;
  }

  const [record] = await db
    .select()
    .from(cookieConsentsTable)
    .where(eq(cookieConsentsTable.subjectKey, subjectKey));

  if (!record) {
    res.json({
      decided: false,
      essential: true,
      analytics: false,
      marketing: false,
      updatedAt: null,
    });
    return;
  }

  res.json({
    decided: true,
    essential: record.essential,
    analytics: record.analytics,
    marketing: record.marketing,
    updatedAt: record.updatedAt.toISOString(),
  });
});

router.post("/privacy/consent", optionalAuth, async (req, res) => {
  const parsed = SaveCookieConsentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid consent preferences." });
    return;
  }

  const subjectKey = req.authUser?.id ?? getOrCreateGuestToken(req, res);

  const [saved] = await db
    .insert(cookieConsentsTable)
    .values({
      subjectKey,
      essential: true,
      analytics: parsed.data.analytics,
      marketing: parsed.data.marketing,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: cookieConsentsTable.subjectKey,
      set: {
        analytics: parsed.data.analytics,
        marketing: parsed.data.marketing,
        updatedAt: new Date(),
      },
    })
    .returning();

  res.cookie(CONSENT_COOKIE, subjectKey, {
    ...baseCookieOptions("lax"),
    maxAge: 365 * 24 * 60 * 60 * 1000,
  });

  res.json({
    decided: true,
    essential: saved.essential,
    analytics: saved.analytics,
    marketing: saved.marketing,
    updatedAt: saved.updatedAt.toISOString(),
  });
});

export default router;
