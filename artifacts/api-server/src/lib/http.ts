import type { Request, Response, NextFunction, RequestHandler } from "express";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { transaction, session, identify, fail, type Tx, type Identity, type SessionState } from "./store";

type Handler = (tx: Tx, req: Request, res: Response, identity: Identity, state: SessionState) => Promise<unknown>;
export function endpoint(handler: Handler, options: { public?: boolean; noWorkspace?: boolean } = {}): RequestHandler {
  return async (req, res, next): Promise<void> => {
    try {
      const payload = await transaction(async tx => {
        const state = await session(tx, req, res);
        if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
          const token = req.get("x-csrf-token") ?? "";
          if (token.length !== state.csrf.length || !timingSafeEqual(Buffer.from(token), Buffer.from(state.csrf))) fail(403, "Your session changed. Refresh and try again.");
          const origin = req.get("origin");
          const expected = process.env.APP_ORIGIN;
          if (origin && expected && origin !== expected) fail(403, "Request origin is not allowed.");
          if (origin && !expected && new URL(origin).host !== req.get("host") && new URL(origin).host !== req.get("x-forwarded-host")) fail(403, "Request origin is not allowed.");
        }
        const identity = options.public
          ? { userId: "", workspaceId: null, email: "", role: "member" as const, verified: false, demo: false }
          : await identify(tx, state, !options.noWorkspace);
        return handler(tx, req, res, identity, state);
      });
      if (typeof payload === "string") res.send(payload);
      else res.json(payload);
    } catch (error) { next(error); }
  };
}
export function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) fail(400, "Please check the submitted fields and try again.");
  return result.data;
}
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  const e = error as { status?: number; code?: string; name?: string };
  let status = e.status ?? 500;
  let message = status < 500 && error instanceof Error ? error.message : "Something went wrong. Please try again.";
  if (e.code === "23503") { status=409; message="This item is linked to other records. Remove those links first."; }
  if (e.code === "23505") { status=409; message="This change conflicts with an existing record."; }
  if (e.code === "42501" || e.code === "42704") { status=503; message="Secure storage setup is incomplete. Please contact the administrator."; }
  if (e.name === "SyntaxError") { status=400; message="Invalid request."; }
  // Never log full errors: database error detail may contain CRM data.
  if (status >= 500) req.log.error({ code:e.code ?? "internal", requestId:req.id }, "Request failed");
  if (!res.headersSent) res.status(status).json({error: message});
}
