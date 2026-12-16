import { db, auditLogsTable } from "@workspace/db";

export async function recordAuditLog(params: {
  adminUserId: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  await db.insert(auditLogsTable).values({
    adminUserId: params.adminUserId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : null,
    summary: params.summary,
    metadata: params.metadata ?? null,
  });
}
