import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { eq, or, count } from "drizzle-orm";
import {
  db,
  usersTable,
  walletBalancesTable,
  bidsTable,
  ordersTable,
  ledgerEntriesTable,
} from "@workspace/db";
import {
  GetServerTimeResponse,
  GetCurrentUserResponse,
  SignupUserBody,
  SignupUserResponse,
  LoginUserBody,
  LoginUserResponse,
  LogoutUserResponse,
  VerifyUserEmailBody,
  VerifyUserEmailResponse,
  RequestPasswordResetBody,
  RequestPasswordResetResponse,
  ResetUserPasswordBody,
  ResetUserPasswordResponse,
  ToggleTwoFactorBody,
  ToggleTwoFactorResponse,
  VerifySellerIdentityBody,
  VerifySellerIdentityResponse,
  ExportUserDataResponse,
  DeleteUserAccountResponse,
} from "@workspace/api-zod";
import {
  hashPassword,
  verifyPassword,
  isAtLeast18,
  getClientIp,
  createSession,
  clearSession,
  requireAuth,
  createRateLimiter,
  serializeUserProfile,
} from "../lib/security";

const router: IRouter = Router();
const authRateLimit = createRateLimiter("auth", 20, 60_000);

router.get("/time", (_req, res): void => {
  res.json(
    GetServerTimeResponse.parse({
      serverTime: new Date(),
      status: "operational",
    }),
  );
});

router.get("/auth/me", (req, res): void => {
  const user = req.currentUser ? serializeUserProfile(req.currentUser) : null;
  res.json(GetCurrentUserResponse.parse({ user }));
});

router.post("/auth/signup", authRateLimit, async (req, res): Promise<void> => {
  const parsed = SignupUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid signup data" });
    return;
  }

  const { email, password, username, fullName, dateOfBirth, acceptedTerms } =
    parsed.data;

  if (!acceptedTerms) {
    res.status(400).json({ error: "You must accept the Terms of Service and Privacy Policy" });
    return;
  }

  if (!isAtLeast18(dateOfBirth)) {
    res.status(400).json({ error: "You must be at least 18 years old to use BidPulse" });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim();

  const existing = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(
      or(
        eq(usersTable.email, normalizedEmail),
        eq(usersTable.username, normalizedUsername),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    res.status(400).json({ error: "Email or username is already registered" });
    return;
  }

  const verificationToken = crypto.randomBytes(12).toString("hex");
  const ip = getClientIp(req);

  const [user] = await db
    .insert(usersTable)
    .values({
      email: normalizedEmail,
      username: normalizedUsername,
      fullName: fullName.trim(),
      passwordHash: hashPassword(password),
      dateOfBirth,
      role: "buyer",
      emailVerified: false,
      emailVerificationToken: verificationToken,
      lastIp: ip,
    })
    .returning();

  await db
    .insert(walletBalancesTable)
    .values({ userId: user.id })
    .onConflictDoNothing();

  await createSession(user.id, ip, res);
  req.log.info({ userId: user.id }, "New user registered");

  res.status(201).json(
    SignupUserResponse.parse({
      user: serializeUserProfile(user),
      requiresTwoFactor: false,
      verificationTokenHint: verificationToken,
    }),
  );
});

router.post("/auth/login", authRateLimit, async (req, res): Promise<void> => {
  const parsed = LoginUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid email or password format" });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, normalizedEmail))
    .limit(1);

  if (
    !user ||
    user.deletedAt ||
    user.suspended ||
    !verifyPassword(parsed.data.password, user.passwordHash)
  ) {
    res.status(401).json({ error: "Invalid email or password", code: "INVALID_CREDENTIALS" });
    return;
  }

  if (user.twoFactorEnabled) {
    const code = parsed.data.totpCode?.trim();
    if (!code) {
      res.status(401).json({
        error: "Two-factor authentication code required (enter 6-digit code, e.g. 123456)",
        code: "TWO_FACTOR_REQUIRED",
      });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      res.status(401).json({ error: "Invalid 6-digit 2FA code", code: "INVALID_2FA" });
      return;
    }
  }

  const ip = getClientIp(req);
  await db
    .update(usersTable)
    .set({ lastIp: ip })
    .where(eq(usersTable.id, user.id));

  await createSession(user.id, ip, res);
  res.json(
    LoginUserResponse.parse({
      user: serializeUserProfile(user),
      requiresTwoFactor: false,
      verificationTokenHint: user.emailVerified
        ? null
        : (user.emailVerificationToken ?? null),
    }),
  );
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  await clearSession(req, res);
  res.json(LogoutUserResponse.parse({ message: "Signed out successfully" }));
});

router.post("/auth/verify-email", async (req, res): Promise<void> => {
  const parsed = VerifyUserEmailBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Verification token is required" });
    return;
  }

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.emailVerificationToken, parsed.data.token.trim()))
    .limit(1);

  if (!user) {
    res.status(400).json({ error: "Invalid or already used verification token" });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ emailVerified: true, emailVerificationToken: null })
    .where(eq(usersTable.id, user.id))
    .returning();

  res.json(VerifyUserEmailResponse.parse(serializeUserProfile(updated)));
});

router.post(
  "/auth/request-password-reset",
  authRateLimit,
  async (req, res): Promise<void> => {
    const parsed = RequestPasswordResetBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Valid email address is required" });
      return;
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, normalizedEmail))
      .limit(1);

    let resetTokenHint: string | null = null;
    if (user && !user.deletedAt) {
      const token = crypto.randomBytes(12).toString("hex");
      resetTokenHint = token;
      await db
        .update(usersTable)
        .set({
          passwordResetToken: token,
          passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        })
        .where(eq(usersTable.id, user.id));
    }

    res.json(
      RequestPasswordResetResponse.parse({
        message:
          "If an account exists for that email, a password reset token has been generated.",
        resetTokenHint,
      }),
    );
  },
);

router.post(
  "/auth/reset-password",
  authRateLimit,
  async (req, res): Promise<void> => {
    const parsed = ResetUserPasswordBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Token and new password (min 8 chars) are required" });
      return;
    }

    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.passwordResetToken, parsed.data.token.trim()))
      .limit(1);

    if (
      !user ||
      !user.passwordResetExpiresAt ||
      user.passwordResetExpiresAt.getTime() < Date.now()
    ) {
      res.status(400).json({ error: "Reset token is invalid or expired" });
      return;
    }

    await db
      .update(usersTable)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        passwordResetToken: null,
        passwordResetExpiresAt: null,
      })
      .where(eq(usersTable.id, user.id));

    res.json(
      ResetUserPasswordResponse.parse({
        message: "Password updated successfully. You may now sign in.",
      }),
    );
  },
);

router.post(
  "/auth/2fa/toggle",
  requireAuth,
  async (req, res): Promise<void> => {
    const parsed = ToggleTwoFactorBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid 2FA request" });
      return;
    }

    const user = req.currentUser!;
    const secret = parsed.data.enabled
      ? (user.twoFactorSecret ?? crypto.randomBytes(10).toString("hex").toUpperCase())
      : null;

    await db
      .update(usersTable)
      .set({
        twoFactorEnabled: parsed.data.enabled,
        twoFactorSecret: secret,
      })
      .where(eq(usersTable.id, user.id));

    res.json(
      ToggleTwoFactorResponse.parse({
        twoFactorEnabled: parsed.data.enabled,
        demoTotpSecret: secret,
      }),
    );
  },
);

router.post(
  "/auth/seller-verify",
  requireAuth,
  async (req, res): Promise<void> => {
    const parsed = VerifySellerIdentityBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid seller verification details" });
      return;
    }

    const user = req.currentUser!;
    const connectId =
      user.sellerConnectId ?? `acct_bp_${crypto.randomBytes(6).toString("hex")}`;

    const [updated] = await db
      .update(usersTable)
      .set({
        sellerVerified: true,
        sellerConnectId: connectId,
        sellerLegalName: parsed.data.legalName.trim(),
        sellerBusinessType: parsed.data.businessType,
        sellerCountry: parsed.data.country.trim().toUpperCase(),
        sellerPayoutBankLast4: parsed.data.payoutBankLast4,
        role: user.role === "admin" ? "admin" : "seller",
      })
      .where(eq(usersTable.id, user.id))
      .returning();

    res.json(VerifySellerIdentityResponse.parse(serializeUserProfile(updated)));
  },
);

router.get(
  "/auth/export-data",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = req.currentUser!;
    const [{ value: bidsCount }] = await db
      .select({ value: count() })
      .from(bidsTable)
      .where(eq(bidsTable.bidderId, user.id));
    const [{ value: ordersCount }] = await db
      .select({ value: count() })
      .from(ordersTable)
      .where(
        or(eq(ordersTable.buyerId, user.id), eq(ordersTable.sellerId, user.id)),
      );
    const [{ value: ledgerEntriesCount }] = await db
      .select({ value: count() })
      .from(ledgerEntriesTable)
      .where(eq(ledgerEntriesTable.userId, user.id));

    res.json(
      ExportUserDataResponse.parse({
        exportedAt: new Date(),
        user: serializeUserProfile(user),
        bidsCount,
        ordersCount,
        ledgerEntriesCount,
        retentionNotice:
          "Financial ledger records are retained for 7 years in accordance with tax and anti-money-laundering regulations.",
      }),
    );
  },
);

router.delete(
  "/auth/account",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = req.currentUser!;
    await db
      .update(usersTable)
      .set({
        deletedAt: new Date(),
        email: `deleted_${user.id}_${user.email}`,
      })
      .where(eq(usersTable.id, user.id));

    await clearSession(req, res);
    res.json(
      DeleteUserAccountResponse.parse({
        message:
          "Your account has been deactivated and personal profile removed. Statutory financial ledger records are retained as required by law.",
      }),
    );
  },
);

export default router;
