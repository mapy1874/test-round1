import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { eq, and, gt } from "drizzle-orm";
import { db, sessionsTable, usersTable, type User } from "@workspace/db";

export const SESSION_COOKIE_NAME = "bidpulse_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function maskUsername(username: string): string {
  if (username.length <= 2) {
    return `${username[0] ?? "u"}***`;
  }
  return `${username[0]}***${username[username.length - 1]}`;
}

export function isAtLeast18(dateOfBirthStr: string): boolean {
  const dob = new Date(`${dateOfBirthStr}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) {
    return false;
  }
  const now = new Date();
  const age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())
  ) {
    return age - 1 >= 18;
  }
  return age >= 18;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || "127.0.0.1";
}

export async function createSession(
  userId: number,
  ipAddress: string,
  res: Response,
): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessionsTable).values({
    token,
    userId,
    ipAddress,
    expiresAt,
  });

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });

  return token;
}

export async function clearSession(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof token === "string" && token.length > 0) {
    await db.delete(sessionsTable).where(eq(sessionsTable.token, token));
  }
  res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
}

declare global {
  namespace Express {
    interface Request {
      currentUser?: User | null;
    }
  }
}

export async function attachUser(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token !== "string" || !token) {
      req.currentUser = null;
      next();
      return;
    }

    const rows = await db
      .select({ user: usersTable })
      .from(sessionsTable)
      .innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
      .where(
        and(
          eq(sessionsTable.token, token),
          gt(sessionsTable.expiresAt, new Date()),
        ),
      )
      .limit(1);

    const user = rows[0]?.user ?? null;
    if (user && !user.deletedAt && !user.suspended) {
      req.currentUser = user;
    } else {
      req.currentUser = null;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.currentUser) {
    res.status(401).json({ error: "Authentication required", code: "UNAUTHENTICATED" });
    return;
  }
  next();
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.currentUser) {
    res.status(401).json({ error: "Authentication required", code: "UNAUTHENTICATED" });
    return;
  }
  if (req.currentUser.role !== "admin") {
    res.status(403).json({ error: "Admin privileges required", code: "FORBIDDEN" });
    return;
  }
  next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(
  bucketPrefix: string,
  maxRequests: number,
  windowMs: number,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${bucketPrefix}:${req.currentUser?.id ?? getClientIp(req)}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({
        error: "Rate limit exceeded. Please wait a moment and try again.",
        code: "RATE_LIMITED",
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

export function serializeUserProfile(user: User) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    role: user.role as "buyer" | "seller" | "admin",
    emailVerified: user.emailVerified,
    twoFactorEnabled: user.twoFactorEnabled,
    sellerVerified: user.sellerVerified,
    sellerConnectId: user.sellerConnectId ?? null,
    verificationTokenHint: user.emailVerified
      ? null
      : (user.emailVerificationToken ?? null),
    createdAt: user.createdAt,
  };
}
