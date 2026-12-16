import type { Request, Response, NextFunction } from "express";
import { getAuth, clerkClient } from "@clerk/express";
import { eq, sql } from "drizzle-orm";
import { db, usersTable, type UserRecord } from "@workspace/db";
import { ADMIN_2FA_COOKIE, verifyAdmin2faToken } from "../lib/security";

declare global {
  namespace Express {
    interface Request {
      authUser?: UserRecord;
      admin2faVerified?: boolean;
    }
  }
}

function getConfiguredAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Resolves the authenticated Clerk user and JIT-provisions a local user row.
 * Supports test injection via req.headers['x-test-user-id'] ONLY when NODE_ENV === 'test'.
 */
export async function resolveAuthenticatedUser(req: Request): Promise<UserRecord | null> {
  let userId: string | null = null;
  let emailFromClerk: string | null = null;
  let fullNameFromClerk: string | null = null;
  let clerkIsAdmin = false;

  if (process.env.NODE_ENV === "test" && typeof req.headers["x-test-user-id"] === "string") {
    userId = req.headers["x-test-user-id"];
    emailFromClerk =
      typeof req.headers["x-test-user-email"] === "string"
        ? req.headers["x-test-user-email"]
        : `${userId}@test.local`;
    clerkIsAdmin = req.headers["x-test-user-role"] === "admin";
  } else {
    try {
      const auth = getAuth(req);
      userId = (auth?.sessionClaims as { userId?: string } | undefined)?.userId || auth?.userId || null;
    } catch {
      userId = null;
    }
  }

  if (!userId) return null;

  const [existing] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));

  if (existing && !existing.deletedAt) {
    return existing;
  }

  // Fetch user profile from Clerk backend if not in test mode
  if (process.env.NODE_ENV !== "test") {
    try {
      const clerkUser = await clerkClient.users.getUser(userId);
      emailFromClerk =
        clerkUser.primaryEmailAddress?.emailAddress ??
        clerkUser.emailAddresses[0]?.emailAddress ??
        `${userId}@nordicgoods.local`;
      fullNameFromClerk =
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || null;
      clerkIsAdmin =
        (clerkUser.publicMetadata as { role?: string } | undefined)?.role === "admin";
    } catch {
      emailFromClerk = `${userId}@nordicgoods.local`;
    }
  }

  const normalizedEmail = (emailFromClerk ?? `${userId}@nordicgoods.local`).toLowerCase();
  const adminEmails = getConfiguredAdminEmails();

  let shouldBeAdmin = clerkIsAdmin || adminEmails.has(normalizedEmail);

  // In development only, if no admin exists yet, promote the first signed-in user so the store owner can test admin
  if (!shouldBeAdmin && process.env.NODE_ENV === "development") {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(usersTable)
      .where(eq(usersTable.role, "admin"));
    if (count === 0) {
      shouldBeAdmin = true;
    }
  }

  const [created] = await db
    .insert(usersTable)
    .values({
      id: userId,
      email: normalizedEmail,
      fullName: fullNameFromClerk,
      role: shouldBeAdmin ? "admin" : "customer",
    })
    .onConflictDoUpdate({
      target: usersTable.id,
      set: {
        email: normalizedEmail,
        fullName: fullNameFromClerk,
        deletedAt: null,
        updatedAt: new Date(),
      },
    })
    .returning();

  return created;
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (user) {
      req.authUser = user;
      req.admin2faVerified = verifyAdmin2faToken(req.cookies?.[ADMIN_2FA_COOKIE], user.id);
    }
  } catch {
    // Non-fatal for optional auth
  }
  next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  req.authUser = user;
  req.admin2faVerified = verifyAdmin2faToken(req.cookies?.[ADMIN_2FA_COOKIE], user.id);
  next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (user.role !== "admin") {
    res.status(403).json({ error: "Admin privileges required." });
    return;
  }
  req.authUser = user;
  req.admin2faVerified = verifyAdmin2faToken(req.cookies?.[ADMIN_2FA_COOKIE], user.id);
  next();
}

export async function requireAdminWith2FA(req: Request, res: Response, next: NextFunction) {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (user.role !== "admin") {
    res.status(403).json({ error: "Admin privileges required." });
    return;
  }
  const verified = verifyAdmin2faToken(req.cookies?.[ADMIN_2FA_COOKIE], user.id);
  if (!user.twoFactorEnabled || !verified) {
    res.status(403).json({
      error: "Admin two-factor authentication is required for this action.",
      code: "ADMIN_2FA_REQUIRED",
    });
    return;
  }
  req.authUser = user;
  req.admin2faVerified = true;
  next();
}
