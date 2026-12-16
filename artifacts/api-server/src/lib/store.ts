import { pool } from "@workspace/db";
import type { PoolClient, QueryResultRow } from "pg";
import { randomBytes, createHash, createHmac } from "node:crypto";
import type { Request, Response } from "express";

export type Tx = PoolClient;
export type Identity = { userId: string; workspaceId: string | null; role: "admin" | "member"; email: string; verified: boolean; demo: boolean };
export type SessionState = { hash: string; csrf: string; userId: string | null };
export const cookieName = "__Host-dealflow";
export const secret = () => {
  if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is required");
  return process.env.SESSION_SECRET;
};
export const randomToken = () => randomBytes(32).toString("base64url");
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const privateKey = (value: string) => createHmac("sha256", secret()).update(value).digest("hex");
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}
export async function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  try {
    await tx.query("BEGIN");
    // All application access, including authentication, runs as a non-owner role.
    // No fallback: missing role is a deployment configuration error.
    await tx.query("SET LOCAL ROLE dealflow_runtime");
    await tx.query("SET LOCAL statement_timeout='8000ms'");
    await tx.query("SET LOCAL lock_timeout='3000ms'");
    const [guard]=(await tx.query(`SELECT
      (SELECT NOT rolbypassrls AND NOT rolsuper FROM pg_roles WHERE rolname=current_user) AS restricted,
      (SELECT count(*)=6 AND bool_and(c.relrowsecurity AND p.polqual IS NOT NULL AND p.polwithcheck IS NOT NULL)
       FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_policy p ON p.polrelid=c.oid
       WHERE n.nspname='dealflow' AND c.relname IN ('workspaces','members','records','stages','invitations','audit')) AS protected`)).rows;
    if(!guard?.restricted||!guard?.protected) fail(503,"Workspace security configuration needs attention. Access is temporarily unavailable.");
    const result = await fn(tx);
    await tx.query("COMMIT");
    return result;
  } catch (error) {
    await tx.query("ROLLBACK");
    throw error;
  } finally {
    tx.release();
  }
}
export async function rows<T extends QueryResultRow = QueryResultRow>(tx: Tx, sql: string, values: unknown[] = []): Promise<T[]> {
  return (await tx.query<T>(sql, values)).rows;
}
export async function setTenant(tx: Tx, id: string) {
  await tx.query("SELECT set_config('app.workspace_id', $1, true)", [id]);
}
export async function session(tx: Tx, req: Request, res: Response): Promise<SessionState> {
  const token = req.cookies?.[cookieName] as string | undefined;
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
    const [found] = await rows(tx, "SELECT hash, csrf, user_id FROM dealflow.sessions WHERE hash=$1 AND expires_at>now()", [digest(token)]);
    if (found) return { hash: found.hash, csrf: found.csrf, userId: found.user_id };
  }
  return newSession(tx, res, null);
}
export async function newSession(tx: Tx, res: Response, userId: string | null, previousHash?: string): Promise<SessionState> {
  if (previousHash) await tx.query("DELETE FROM dealflow.sessions WHERE hash=$1", [previousHash]);
  const token = randomToken(), csrf = randomToken(), hash = digest(token);
  await tx.query("INSERT INTO dealflow.sessions(hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '12 hours')", [hash,userId,csrf]);
  res.cookie(cookieName, token, { secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 12 * 3600 * 1000 });
  return { hash, csrf, userId };
}
export async function identify(tx: Tx, state: SessionState, requireWorkspace = true): Promise<Identity> {
  if (!state.userId) fail(401, "Please sign in to continue.");
  await tx.query("SELECT set_config('app.user_id',$1,true)", [state.userId]);
  const [user] = await rows(tx, "SELECT id,email,verified,demo FROM dealflow.users WHERE id=$1", [state.userId]);
  if (!user) fail(401, "Please sign in to continue.");
  const [member] = await rows(tx, "SELECT workspace_id,role FROM dealflow.members WHERE id=$1", [state.userId]);
  if (!user.verified && requireWorkspace) fail(403, "Verify your email before continuing.");
  if (!member && requireWorkspace) fail(403, "Create your workspace first.");
  if (member) {
    await setTenant(tx, member.workspace_id);
    const [workspace] = await rows(tx, "SELECT id FROM dealflow.workspaces WHERE id=$1 AND (expires_at IS NULL OR expires_at>now())", [member.workspace_id]);
    if (!workspace) fail(401, "This demo has expired. Start a new demo.");
  }
  return { userId: user.id, workspaceId: member?.workspace_id ?? null, role: member?.role ?? "member", email: user.email, verified:user.verified, demo:user.demo };
}
export function admin(identity: Identity) {
  if (identity.role !== "admin") fail(403, "Only workspace admins can do that.");
}
export async function audit(tx: Tx, identity: Identity, action: string) {
  if (identity.workspaceId) await tx.query("INSERT INTO dealflow.audit(workspace_id,actor_id,action) VALUES($1,$2,$3)", [identity.workspaceId,identity.userId,action]);
}
// Locking the workspace serializes sensitive membership and stage mutations.
export async function lockWorkspace(tx: Tx, identity: Identity) {
  await tx.query("SELECT id FROM dealflow.workspaces WHERE id=$1 FOR UPDATE", [identity.workspaceId]);
}
export async function limit(tx: Tx, key: string, max: number, minutes = 15) {
  // Hashes, not raw IP addresses/emails, are stored. Shared across processes.
  const [entry] = await rows(tx, `INSERT INTO dealflow.rate_limits(key,count,expires_at)
    VALUES($1,'1',now()+($2 * interval '1 minute'))
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.expires_at<now() THEN '1' ELSE (rate_limits.count::integer+1)::text END,
    expires_at=CASE WHEN rate_limits.expires_at<now() THEN excluded.expires_at ELSE rate_limits.expires_at END RETURNING count`, [privateKey(key), minutes]);
  return Number(entry?.count) <= max;
}
