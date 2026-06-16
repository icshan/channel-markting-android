/**
 * Admin user / points service.
 *
 * Lets administrators view end-user accounts, suspend / restore them, and
 * record manual points adjustments.
 */
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { AppError } from "../http/errors.js";

export const ListUsersSchema = z.object({
  search: z.string().max(60).optional(),
  status: z.enum(["ACTIVE", "DISABLED"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function listUsers(input: z.infer<typeof ListUsersSchema>) {
  const params: unknown[] = [];
  const conditions: string[] = [];
  if (input.search) {
    params.push(`%${input.search}%`);
    conditions.push(`u.username ilike $${params.length}`);
  }
  if (input.status) {
    params.push(input.status);
    conditions.push(`u.status = $${params.length}`);
  }
  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  params.push(input.limit, input.offset);
  const result = await pool.query(
    `
      select u.id, u.username, u.status, u.points_balance, u.claim_suspended_until,
             u.created_at, u.updated_at,
             (select count(*) from task_batches tb where tb.user_id = u.id)::int as task_count,
             (select count(*) from task_items ti
              join task_batches tb on tb.id = ti.task_batch_id
              where tb.user_id = u.id and ti.status = 'SENT')::int as success_count
      from users u
      ${where}
      order by u.created_at desc
      limit $${params.length - 1} offset $${params.length}
    `,
    params,
  );
  const totalResult = await pool.query(
    `select count(*)::int as total from users u ${where}`,
    params.slice(0, params.length - 2),
  );
  return { items: result.rows, total: totalResult.rows[0].total };
}

export async function getUserDetail(userId: string) {
  const userResult = await pool.query(
    `select id, username, status, points_balance, claim_suspended_until, created_at, updated_at
     from users where id = $1`,
    [userId],
  );
  if (!userResult.rowCount) throw new AppError("User not found.", 404);
  return userResult.rows[0];
}

export const UpdateUserStatusSchema = z.object({
  status: z.enum(["ACTIVE", "DISABLED"]),
});

export async function updateUserStatus(userId: string, input: z.infer<typeof UpdateUserStatusSchema>) {
  const before = await pool.query("select id, status from users where id = $1", [userId]);
  if (!before.rowCount) throw new AppError("User not found.", 404);
  const after = await pool.query(
    "update users set status = $2, updated_at = now() where id = $1 returning id, status",
    [userId, input.status],
  );
  return { before: before.rows[0], after: after.rows[0] };
}

export const SuspendUserClaimSchema = z.object({
  // null/undefined = clear suspension; ISO string = suspend until that time.
  until: z.string().datetime().nullable().optional(),
});

export async function suspendUserClaim(userId: string, input: z.infer<typeof SuspendUserClaimSchema>) {
  const before = await pool.query("select id, claim_suspended_until from users where id = $1", [userId]);
  if (!before.rowCount) throw new AppError("User not found.", 404);
  const after = await pool.query(
    "update users set claim_suspended_until = $2, updated_at = now() where id = $1 returning id, claim_suspended_until",
    [userId, input.until ?? null],
  );
  return { before: before.rows[0], after: after.rows[0] };
}

export const AdjustPointsSchema = z.object({
  amount: z.number().int().refine((v) => v !== 0, "Amount must be non-zero."),
  description: z.string().min(1).max(200),
  // entry_type: MANUAL_ADJUSTMENT for arbitrary, REVERSAL for backing out a reward.
  entryType: z.enum(["MANUAL_ADJUSTMENT", "REVERSAL"]).default("MANUAL_ADJUSTMENT"),
});

export async function adjustUserPoints(userId: string, input: z.infer<typeof AdjustPointsSchema>) {
  return withTransaction(async (client) => {
    const balance = await client.query(
      "select points_balance from users where id = $1 for update",
      [userId],
    );
    if (!balance.rowCount) throw new AppError("User not found.", 404);
    const next = balance.rows[0].points_balance + input.amount;
    if (next < 0) throw new AppError("Adjustment would result in a negative balance.", 409);
    await client.query("update users set points_balance = $2, updated_at = now() where id = $1", [userId, next]);
    const ledger = await client.query(
      `
        insert into points_ledger (user_id, entry_type, amount, balance_after, description)
        values ($1, $2, $3, $4, $5)
        returning *
      `,
      [userId, input.entryType, input.amount, next, input.description],
    );
    return ledger.rows[0];
  });
}

export const ListUserPointsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function listUserPoints(userId: string, input: z.infer<typeof ListUserPointsSchema>) {
  const result = await pool.query(
    `
      select id, entry_type, amount, balance_after, task_item_id, description, created_at
      from points_ledger
      where user_id = $1
      order by created_at desc, id desc
      limit $2 offset $3
    `,
    [userId, input.limit, input.offset],
  );
  return result.rows;
}
