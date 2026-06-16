/**
 * Admin task management service.
 *
 * Provides read-side aggregations and operator controls (stop, release) over
 * task batches. Stopping a task releases reserved numbers back to AVAILABLE
 * so other workers can pick them up.
 */
import { z } from "zod";
import { pool, withTransaction, type DbClient } from "../db/pool.js";
import { AppError } from "../http/errors.js";

export const ListAdminTasksSchema = z.object({
  campaignId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  status: z.enum([
    "CLAIMED", "RUNNING", "PAUSED", "COMPLETED", "ABANDONED", "EXPIRED", "STOPPED",
  ]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function listAdminTasks(input: z.infer<typeof ListAdminTasksSchema>) {
  const params: unknown[] = [];
  const conditions: string[] = [];
  if (input.campaignId) {
    params.push(input.campaignId);
    conditions.push(`tb.campaign_id = $${params.length}`);
  }
  if (input.userId) {
    params.push(input.userId);
    conditions.push(`tb.user_id = $${params.length}`);
  }
  if (input.status) {
    params.push(input.status);
    conditions.push(`tb.status = $${params.length}`);
  }
  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  params.push(input.limit, input.offset);
  const result = await pool.query(
    `
      select tb.*, c.name as campaign_name, u.username as user_username
      from task_batches tb
      join campaigns c on c.id = tb.campaign_id
      join users u on u.id = tb.user_id
      ${where}
      order by tb.created_at desc
      limit $${params.length - 1} offset $${params.length}
    `,
    params,
  );
  const totalResult = await pool.query(
    `select count(*)::int as total from task_batches tb ${where}`,
    params.slice(0, params.length - 2),
  );
  return { items: result.rows, total: totalResult.rows[0].total };
}

export async function getAdminTaskDetail(taskId: string) {
  const taskResult = await pool.query(
    `
      select tb.*, c.name as campaign_name, u.username as user_username
      from task_batches tb
      join campaigns c on c.id = tb.campaign_id
      join users u on u.id = tb.user_id
      where tb.id = $1
    `,
    [taskId],
  );
  if (!taskResult.rowCount) throw new AppError("Task not found.", 404);
  const itemsResult = await pool.query(
    `
      select ti.*, cn.phone_e164, cn.country_code,
             ti.content_snapshot ->> 'imageUrl' as image_url,
             ti.content_snapshot ->> 'caption'  as caption,
             ti.content_snapshot ->> 'linkUrl'  as link_url
      from task_items ti
      join campaign_numbers cn on cn.id = ti.campaign_number_id
      where ti.task_batch_id = $1
      order by ti.sequence_no
    `,
    [taskId],
  );
  return { task: taskResult.rows[0], items: itemsResult.rows };
}

/**
 * Stop a task and release any unfinished items so other workers can pick the
 * numbers up again. Idempotent on already-stopped or completed tasks.
 */
export async function adminStopTask(taskId: string, reason: string) {
  return withTransaction(async (client) => {
    const before = await client.query(
      "select * from task_batches where id = $1 for update",
      [taskId],
    );
    if (!before.rowCount) throw new AppError("Task not found.", 404);
    const task = before.rows[0];
    if (["COMPLETED", "EXPIRED", "STOPPED", "ABANDONED"].includes(task.status)) {
      return { before: task, after: task, alreadyFinal: true };
    }
    const stopped = await client.query(
      `
        update task_batches
        set status = 'STOPPED', pause_reason = $2, updated_at = now()
        where id = $1
        returning *
      `,
      [taskId, reason],
    );
    await releaseUnfinishedTaskItems(client, taskId);
    return { before: task, after: stopped.rows[0], alreadyFinal: false };
  });
}

async function releaseUnfinishedTaskItems(db: DbClient, taskId: string) {
  await db.query(
    `
      update campaign_numbers cn
      set status = 'AVAILABLE',
          active_task_item_id = null,
          updated_at = now()
      from task_items ti
      where ti.task_batch_id = $1
        and ti.campaign_number_id = cn.id
        and ti.status in ('PENDING', 'RUNNING', 'FAILED', 'RELEASED')
        and cn.status = 'RESERVED'
    `,
    [taskId],
  );
  await db.query(
    `
      update task_items
      set status = 'RELEASED', updated_at = now()
      where task_batch_id = $1
        and status in ('PENDING', 'RUNNING', 'FAILED')
    `,
    [taskId],
  );
}
