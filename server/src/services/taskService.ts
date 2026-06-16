import { z } from "zod";
import { config } from "../config.js";
import { withTransaction, type DbClient } from "../db/pool.js";
import { pickContentVersion } from "../domain/contentAllocation.js";
import { verifyEvidenceSignature } from "../domain/evidenceSignature.js";
import { AppError } from "../http/errors.js";
import { isGlobalStopSendingEnabled } from "./settingsService.js";

export const ClaimTaskSchema = z.object({
  campaignId: z.string().uuid(),
  clientIdempotencyKey: z.string().min(8).max(128),
});

export const ReportSendResultSchema = z.object({
  taskItemId: z.string().uuid(),
  requestId: z.string().min(8).max(128),
  attemptNo: z.number().int().positive(),
  status: z.enum(["SENT", "FAILED", "INVALID"]),
  failureCode: z.string().max(80).optional(),
  evidencePayload: z.record(z.unknown()).default({}),
  evidenceSignature: z.string().max(512).optional(),
});

export const HeartbeatTaskSchema = z.object({
  automationState: z.string().max(200).optional(),
});

export const PauseTaskSchema = z.object({
  reason: z.string().max(200).default("USER_PAUSED"),
});

export async function listTasks(db: DbClient, userId: string) {
  await expireOverdueTasks(db, userId);
  const result = await db.query(
    `
      select
        tb.*,
        c.name as campaign_name,
        coalesce(sum(pl.amount) filter (where pl.entry_type = 'SEND_REWARD'), 0)::int as points_earned
      from task_batches tb
      join campaigns c on c.id = tb.campaign_id
      left join task_items ti on ti.task_batch_id = tb.id
      left join points_ledger pl on pl.task_item_id = ti.id
      where tb.user_id = $1
      group by tb.id, c.name
      order by tb.created_at desc
    `,
    [userId],
  );
  return result.rows;
}

export async function getTaskItems(db: DbClient, userId: string, taskId: string) {
  await expireOverdueTasks(db, userId);
  const result = await db.query(
    `
      select
        ti.*,
        cn.phone_e164,
        ti.content_snapshot ->> 'imageUrl' as image_url,
        ti.content_snapshot ->> 'caption' as caption,
        ti.content_snapshot ->> 'linkUrl' as link_url
      from task_items ti
      join task_batches tb on tb.id = ti.task_batch_id
      join campaign_numbers cn on cn.id = ti.campaign_number_id
      where tb.user_id = $1 and tb.id = $2
      order by ti.sequence_no
    `,
    [userId, taskId],
  );
  return result.rows;
}

export async function claimTask(
  userId: string,
  input: z.infer<typeof ClaimTaskSchema>,
) {
  return withTransaction(async (client) => {
    await expireOverdueTasks(client, userId);
    if (await isGlobalStopSendingEnabled(client)) {
      throw new AppError("Sending is globally stopped.", 409);
    }

    const existing = await client.query(
      `
        select *
        from task_batches
        where user_id = $1 and client_idempotency_key = $2
      `,
      [userId, input.clientIdempotencyKey],
    );
    if (existing.rows[0]) return existing.rows[0];

    const openTasks = await client.query(
      `
        select count(*)::int as count
        from task_batches
        where user_id = $1 and status in ('CLAIMED', 'RUNNING', 'PAUSED')
      `,
      [userId],
    );
    if (openTasks.rows[0].count >= 3) {
      throw new AppError("User already has 3 open tasks.", 409);
    }

    const sameCampaign = await client.query(
      `
        select 1
        from task_batches
        where user_id = $1
          and campaign_id = $2
          and status in ('CLAIMED', 'RUNNING', 'PAUSED')
        limit 1
      `,
      [userId, input.campaignId],
    );
    if (sameCampaign.rowCount) {
      throw new AppError("User already has an open task for this campaign.", 409);
    }

    const campaignResult = await client.query(
      `
        select *
        from campaigns
        where id = $1 and status = 'ACTIVE'
        for update
      `,
      [input.campaignId],
    );
    const campaign = campaignResult.rows[0];
    if (!campaign) throw new AppError("Campaign is not active.", 404);

    const dailySent = await client.query(
      `
        select count(*)::int as count
        from task_items ti
        join task_batches tb on tb.id = ti.task_batch_id
        where tb.user_id = $1
          and tb.campaign_id = $2
          and ti.status = 'SENT'
          and ti.sent_at >= date_trunc('day', now())
      `,
      [userId, input.campaignId],
    );
    const remainingQuota = campaign.daily_send_limit - dailySent.rows[0].count;
    if (remainingQuota < campaign.batch_size) {
      throw new AppError("Daily send quota is not enough for another batch.", 409);
    }

    const contentVersions = await client.query(
      `
        select
          id,
          allocation_weight as "allocationWeight",
          image_url,
          caption,
          link_url
        from campaign_content_versions
        where campaign_id = $1 and status = 'ACTIVE'
        order by created_at, id
      `,
      [input.campaignId],
    );
    if (!contentVersions.rows.length) {
      throw new AppError("Campaign has no active content versions.", 409);
    }

    const numbers = await client.query(
      `
        select *
        from campaign_numbers
        where campaign_id = $1 and status = 'AVAILABLE'
        order by created_at, id
        for update skip locked
        limit $2
      `,
      [input.campaignId, campaign.batch_size],
    );
    if (numbers.rows.length < campaign.batch_size) {
      throw new AppError("Campaign numbers are temporarily unavailable.", 409);
    }

    const taskResult = await client.query(
      `
        insert into task_batches (
          campaign_id,
          user_id,
          expires_at,
          total_count,
          client_idempotency_key
        )
        values ($1, $2, now() + ($3 || ' seconds')::interval, $4, $5)
        returning *
      `,
      [
        input.campaignId,
        userId,
        campaign.claim_ttl_seconds,
        campaign.batch_size,
        input.clientIdempotencyKey,
      ],
    );
    const task = taskResult.rows[0];

    for (let index = 0; index < numbers.rows.length; index += 1) {
      const number = numbers.rows[index];
      const version = pickContentVersion(contentVersions.rows, index);
      const versionRow = contentVersions.rows.find((row) => row.id === version.id)!;
      const itemResult = await client.query(
        `
          insert into task_items (
            task_batch_id,
            campaign_number_id,
            content_version_id,
            sequence_no,
            content_snapshot
          )
          values ($1, $2, $3, $4, $5)
          returning id
        `,
        [
          task.id,
          number.id,
          version.id,
          index + 1,
          {
            imageUrl: versionRow.image_url,
            caption: versionRow.caption,
            linkUrl: versionRow.link_url,
          },
        ],
      );
      await client.query(
        `
          update campaign_numbers
          set status = 'RESERVED',
              active_task_item_id = $1,
              updated_at = now()
          where id = $2
        `,
        [itemResult.rows[0].id, number.id],
      );
    }

    return task;
  });
}

export async function reportSendResult(
  userId: string,
  input: z.infer<typeof ReportSendResultSchema>,
) {
  return withTransaction(async (client) => {
    await expireOverdueTasks(client, userId);
    if (await isGlobalStopSendingEnabled(client)) {
      throw new AppError("Sending is globally stopped.", 409);
    }

    const taskItemResult = await client.query(
      `
        select
          ti.*,
          tb.user_id,
          tb.campaign_id,
          c.points_per_success
        from task_items ti
        join task_batches tb on tb.id = ti.task_batch_id
        join campaigns c on c.id = tb.campaign_id
        where ti.id = $1 and tb.user_id = $2 and tb.status in ('CLAIMED', 'RUNNING')
        for update
      `,
      [input.taskItemId, userId],
    );
    const item = taskItemResult.rows[0];
    if (!item) throw new AppError("Task item not found.", 404);

    if (input.status === "SENT") {
      if (!input.evidenceSignature) throw new AppError("Evidence signature is required.", 400);
      const verified = verifyEvidenceSignature(
        {
          taskItemId: input.taskItemId,
          requestId: input.requestId,
          attemptNo: input.attemptNo,
          status: input.status,
          evidencePayload: input.evidencePayload,
        },
        input.evidenceSignature,
        config.EVIDENCE_SIGNING_SECRET,
      );
      if (!verified) throw new AppError("Evidence signature is invalid.", 400);
    }

    await client.query(
      `
        insert into send_attempts (
          task_item_id,
          attempt_no,
          request_id,
          status,
          failure_code,
          evidence_payload,
          evidence_signature
        )
        values ($1, $2, $3, $4, $5, $6, $7)
        on conflict (request_id) do nothing
      `,
      [
        input.taskItemId,
        input.attemptNo,
        input.requestId,
        input.status,
        input.failureCode ?? null,
        input.evidencePayload,
        input.evidenceSignature ?? null,
      ],
    );

    if (item.status === "SENT" || item.status === "INVALID") {
      return { taskItemId: item.id, status: item.status, alreadyFinal: true };
    }

    if (input.status === "SENT") {
      await markSentAndReward(client, item);
      return { taskItemId: item.id, status: "SENT", alreadyFinal: false };
    }

    if (input.status === "INVALID") {
      await client.query(
        `
          update task_items
          set status = 'INVALID', failure_code = $2, verified_at = now(), updated_at = now()
          where id = $1
        `,
        [item.id, input.failureCode ?? "NO_WHATSAPP"],
      );
      await client.query(
        `
          update campaign_numbers
          set status = 'INVALID',
              invalid_reason = $2,
              active_task_item_id = null,
              updated_at = now()
          where id = $1
        `,
        [item.campaign_number_id, input.failureCode ?? "NO_WHATSAPP"],
      );
      await updateTaskCounters(client, item.task_batch_id);
      return { taskItemId: item.id, status: "INVALID", alreadyFinal: false };
    }

    await client.query(
      `
        update task_items
        set status = 'FAILED',
            failure_code = $2,
            attempt_count = greatest(attempt_count, $3),
            updated_at = now()
        where id = $1
      `,
      [item.id, input.failureCode ?? "SEND_FAILED", input.attemptNo],
    );
    await updateTaskCounters(client, item.task_batch_id);
    return { taskItemId: item.id, status: "FAILED", alreadyFinal: false };
  });
}

export async function heartbeatTask(
  userId: string,
  taskId: string,
  input: z.infer<typeof HeartbeatTaskSchema>,
) {
  return withTransaction(async (client) => {
    await expireOverdueTasks(client, userId);

    const result = await client.query(
      `
        update task_batches
        set status = 'RUNNING',
            last_heartbeat_at = now(),
            automation_state = $3,
            started_at = coalesce(started_at, now()),
            updated_at = now()
        where id = $1
          and user_id = $2
          and status in ('CLAIMED', 'RUNNING')
        returning *
      `,
      [taskId, userId, input.automationState ?? null],
    );
    if (!result.rowCount) throw new AppError("Task is not running or claimable.", 409);
    return result.rows[0];
  });
}

export async function pauseTask(
  userId: string,
  taskId: string,
  input: z.infer<typeof PauseTaskSchema>,
) {
  return withTransaction(async (client) => {
    await expireOverdueTasks(client, userId);

    const result = await client.query(
      `
        update task_batches
        set status = 'PAUSED',
            pause_reason = $3,
            ttl_frozen_at = now(),
            ttl_remaining_seconds = greatest(0, extract(epoch from (expires_at - now()))::int),
            updated_at = now()
        where id = $1
          and user_id = $2
          and status in ('CLAIMED', 'RUNNING')
        returning *
      `,
      [taskId, userId, input.reason],
    );
    if (!result.rowCount) throw new AppError("Task cannot be paused.", 409);
    return result.rows[0];
  });
}

export async function resumeTask(userId: string, taskId: string) {
  return withTransaction(async (client) => {
    if (await isGlobalStopSendingEnabled(client)) {
      throw new AppError("Sending is globally stopped.", 409);
    }

    const result = await client.query(
      `
        update task_batches
        set status = 'RUNNING',
            pause_reason = null,
            expires_at = now() + (coalesce(ttl_remaining_seconds, 0) || ' seconds')::interval,
            ttl_frozen_at = null,
            ttl_remaining_seconds = null,
            last_heartbeat_at = now(),
            started_at = coalesce(started_at, now()),
            updated_at = now()
        where id = $1
          and user_id = $2
          and status = 'PAUSED'
          and coalesce(ttl_remaining_seconds, 0) > 0
        returning *
      `,
      [taskId, userId],
    );
    if (!result.rowCount) throw new AppError("Task cannot be resumed.", 409);
    return result.rows[0];
  });
}

export async function expireOverdueTasks(db: DbClient, userId?: string) {
  const expired = await db.query(
    `
      update task_batches
      set status = 'EXPIRED',
          updated_at = now()
      where status in ('CLAIMED', 'RUNNING')
        and expires_at <= now()
        and ($1::uuid is null or user_id = $1)
      returning id
    `,
    [userId ?? null],
  );

  for (const row of expired.rows) {
    await releaseUnfinishedTaskItems(db, row.id);
  }

  return { expired: expired.rowCount ?? 0 };
}

async function markSentAndReward(client: DbClient, item: any) {
  await client.query(
    `
      update task_items
      set status = 'SENT',
          sent_at = now(),
          verified_at = now(),
          updated_at = now()
      where id = $1
    `,
    [item.id],
  );
  await client.query(
    `
      update campaign_numbers
      set status = 'COMPLETED',
          active_task_item_id = null,
          updated_at = now()
      where id = $1
    `,
    [item.campaign_number_id],
  );

  const balance = await client.query(
    "select points_balance from users where id = $1 for update",
    [item.user_id],
  );
  const nextBalance = balance.rows[0].points_balance + item.points_per_success;
  await client.query(
    "update users set points_balance = $2, updated_at = now() where id = $1",
    [item.user_id, nextBalance],
  );
  await client.query(
    `
      insert into points_ledger (
        user_id,
        entry_type,
        amount,
        balance_after,
        task_item_id,
        description
      )
      values ($1, 'SEND_REWARD', $2, $3, $4, $5)
      on conflict do nothing
    `,
    [
      item.user_id,
      item.points_per_success,
      nextBalance,
      item.id,
      "WhatsApp send reward",
    ],
  );
  await updateTaskCounters(client, item.task_batch_id);
}

async function updateTaskCounters(client: DbClient, taskBatchId: string) {
  await client.query(
    `
      update task_batches tb
      set success_count = counts.success_count,
          failed_count = counts.failed_count,
          invalid_count = counts.invalid_count,
          status = case
            when counts.final_count >= tb.total_count then 'COMPLETED'::task_status
            else tb.status
          end,
          completed_at = case
            when counts.final_count >= tb.total_count then coalesce(tb.completed_at, now())
            else tb.completed_at
          end,
          updated_at = now()
      from (
        select
          count(*) filter (where status = 'SENT')::int as success_count,
          count(*) filter (where status = 'FAILED')::int as failed_count,
          count(*) filter (where status = 'INVALID')::int as invalid_count,
          count(*) filter (where status in ('SENT', 'FAILED', 'INVALID', 'RELEASED'))::int as final_count
        from task_items
        where task_batch_id = $1
      ) counts
      where tb.id = $1
    `,
    [taskBatchId],
  );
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
      set status = 'RELEASED',
          updated_at = now()
      where task_batch_id = $1
        and status in ('PENDING', 'RUNNING', 'FAILED')
    `,
    [taskId],
  );
}
