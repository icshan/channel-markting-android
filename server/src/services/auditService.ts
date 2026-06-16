/**
 * Audit log service.
 *
 * All admin mutations call recordAudit() from the route layer with the actor,
 * action, resource, and a before/after snapshot when applicable.
 */
import { z } from "zod";
import { pool } from "../db/pool.js";

export type AuditEntry = {
  adminUserId: string | null;
  adminUsername: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string | null;
  beforeSnapshot?: unknown;
  afterSnapshot?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
  success?: boolean;
  failureReason?: string | null;
};

export async function recordAudit(entry: AuditEntry): Promise<void> {
  await pool.query(
    `
      insert into audit_logs (
        admin_user_id, admin_username, action, resource_type, resource_id,
        before_snapshot, after_snapshot, ip_address, user_agent, success, failure_reason
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    `,
    [
      entry.adminUserId,
      entry.adminUsername,
      entry.action,
      entry.resourceType ?? "",
      entry.resourceId ?? null,
      entry.beforeSnapshot != null ? JSON.stringify(entry.beforeSnapshot) : null,
      entry.afterSnapshot != null ? JSON.stringify(entry.afterSnapshot) : null,
      entry.ipAddress ?? null,
      entry.userAgent ?? null,
      entry.success ?? true,
      entry.failureReason ?? null,
    ],
  );
}

export const ListAuditLogsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  cursor: z.string().datetime().optional(),
  adminUserId: z.string().uuid().optional(),
  resourceType: z.string().max(80).optional(),
  resourceId: z.string().max(120).optional(),
  action: z.string().max(80).optional(),
});

export async function listAuditLogs(input: z.infer<typeof ListAuditLogsSchema>) {
  // Cursor-based pagination over created_at to keep large logs cheap.
  const params: unknown[] = [];
  const conditions: string[] = [];
  if (input.cursor) {
    params.push(input.cursor);
    conditions.push(`created_at < $${params.length}`);
  }
  if (input.adminUserId) {
    params.push(input.adminUserId);
    conditions.push(`admin_user_id = $${params.length}`);
  }
  if (input.resourceType) {
    params.push(input.resourceType);
    conditions.push(`resource_type = $${params.length}`);
  }
  if (input.resourceId) {
    params.push(input.resourceId);
    conditions.push(`resource_id = $${params.length}`);
  }
  if (input.action) {
    params.push(input.action);
    conditions.push(`action = $${params.length}`);
  }
  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  params.push(input.limit);
  const result = await pool.query(
    `
      select id, admin_user_id, admin_username, action, resource_type, resource_id,
             before_snapshot, after_snapshot, ip_address, user_agent, success, failure_reason, created_at
      from audit_logs
      ${where}
      order by created_at desc
      limit $${params.length}
    `,
    params,
  );
  const rows = result.rows;
  const nextCursor = rows.length === input.limit ? rows[rows.length - 1].created_at : null;
  return { items: rows, nextCursor };
}
