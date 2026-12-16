import crypto from "node:crypto";
import type { Request, Response, NextFunction, CookieOptions } from "express";
import rateLimit from "express-rate-limit";

const isProduction = process.env.NODE_ENV === "production";

export const GUEST_CART_COOKIE = "ng_cart_sid";
export const ADMIN_2FA_COOKIE = "ng_admin_2fa";
export const CONSENT_COOKIE = "ng_consent";

function getSigningSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (isProduction) {
    throw new Error("SESSION_SECRET must be set in production");
  }
  return "dev-nordicgoods-session-secret-change-me";
}

export function baseCookieOptions(sameSite: "lax" | "strict" = "lax"): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    path: "/",
  };
}

export function signToken(payload: string): string {
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySignedToken(token: string | undefined): string | null {
  if (!token) return null;
  const lastDot = token.lastIndexOf(".");
  if (lastDot <= 0) return null;
  const payload = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return payload;
}

export function createAdmin2faToken(userId: string): string {
  const exp = Date.now() + 8 * 60 * 60 * 1000; // 8 hours
  return signToken(`${userId}:${exp}`);
}

export function verifyAdmin2faToken(token: string | undefined, expectedUserId: string): boolean {
  const payload = verifySignedToken(token);
  if (!payload) return false;
  const [userId, expRaw] = payload.split(":");
  if (userId !== expectedUserId) return false;
  const exp = Number(expRaw);
  return Number.isFinite(exp) && exp > Date.now();
}

export function hashPii(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex").slice(0, 16);
}

/**
 * CSRF defense-in-depth for state-changing browser requests:
 * Verifies Origin/Referer matches Host when present (SameSite cookies also protect sessions).
 */
export function csrfOriginCheck(req: Request, res: Response, next: NextFunction) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }
  // Stripe webhooks use HMAC signature verification, not browser cookies
  if (req.path === "/stripe/webhook" || req.originalUrl.startsWith("/api/stripe/webhook")) {
    return next();
  }
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      const allowedHost = Array.isArray(host) ? host[0] : host.split(",")[0].trim();
      if (originHost !== allowedHost) {
        return res.status(403).json({ error: "Cross-origin request blocked by CSRF policy." });
      }
    } catch {
      return res.status(403).json({ error: "Invalid Origin header." });
    }
  }
  next();
}

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateUploadedImage(buffer: Buffer, mimeType: string): { ok: true; ext: string } | { ok: false; error: string } {
  if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
    return { ok: false, error: "Only JPEG, PNG, WebP, and AVIF images are allowed." };
  }
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Image must be between 1 byte and 5 MB." };
  }
  // Validate magic bytes
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";
  const isAvif =
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString("ascii") === "ftyp";

  if (mimeType === "image/jpeg" && isJpeg) return { ok: true, ext: ".jpg" };
  if (mimeType === "image/png" && isPng) return { ok: true, ext: ".png" };
  if (mimeType === "image/webp" && isWebp) return { ok: true, ext: ".webp" };
  if (mimeType === "image/avif" && isAvif) return { ok: true, ext: ".avif" };

  return { ok: false, error: "File contents do not match the declared image format." };
}

export const promoRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many promo code attempts. Please try again shortly." },
});

export const checkoutRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many checkout attempts. Please wait a moment and try again." },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many verification attempts. Please wait before trying again." },
});
