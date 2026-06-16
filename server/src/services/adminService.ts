import { z } from "zod";
import { withTransaction, type DbClient } from "../db/pool.js";
import { AppError } from "../http/errors.js";

export const CreateCampaignSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(1000).default(""),
  language: z.enum(["ZH", "EN"]).default("ZH"),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "ENDED"]).default("DRAFT"),
  batchSize: z.number().int().positive().max(500).default(20),
  pointsPerSuccess: z.number().int().min(0).max(100000).default(1),
  claimTtlSeconds: z.number().int().positive().max(86400).default(3600),
  dailySendLimit: z.number().int().positive().max(10000).default(200),
  intervalMinSeconds: z.number().int().min(0).max(3600).default(20),
  intervalMaxSeconds: z.number().int().min(0).max(3600).default(60),
  restAfterCount: z.number().int().min(0).max(10000).default(0),
  restSeconds: z.number().int().min(0).max(86400).default(0),
}).refine((value) => value.intervalMaxSeconds >= value.intervalMinSeconds, {
  message: "intervalMaxSeconds must be greater than or equal to intervalMinSeconds.",
  path: ["intervalMaxSeconds"],
});

// Campaigns can only be edited freely while in DRAFT. After publish only
// "soft" fields (description, daily limits, intervals, rest rule) are
// allowed; immutable fields like batch size or points per success would
// invalidate already claimed tasks.
export const UpdateCampaignSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(1000).optional(),
  language: z.enum(["ZH", "EN"]).optional(),
  batchSize: z.number().int().positive().max(500).optional(),
  pointsPerSuccess: z.number().int().min(0).max(100000).optional(),
  claimTtlSeconds: z.number().int().positive().max(86400).optional(),
  dailySendLimit: z.number().int().positive().max(10000).optional(),
  intervalMinSeconds: z.number().int().min(0).max(3600).optional(),
  intervalMaxSeconds: z.number().int().min(0).max(3600).optional(),
  restAfterCount: z.number().int().min(0).max(10000).optional(),
  restSeconds: z.number().int().min(0).max(86400).optional(),
});

export const CreateContentVersionSchema = z.object({
  name: z.string().min(1).max(120),
  imageUrl: z.string().url(),
  caption: z.string().min(1).max(4000),
  linkUrl: z.string().url(),
  allocationWeight: z.number().int().positive().max(10000).default(1),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

export const UpdateContentVersionSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  imageUrl: z.string().url().optional(),
  caption: z.string().min(1).max(4000).optional(),
  linkUrl: z.string().url().optional(),
  allocationWeight: z.number().int().positive().max(10000).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

const IMMUTABLE_AFTER_PUBLISH = new Set([
  "name",
  "language",
  "batchSize",
  "pointsPerSuccess",
  "claimTtlSeconds",
]);

export async function listCampaigns(db: DbClient) {
  // Aggregate stats so the campaign table can render numbers / progress at a glance.
  const result = await db.query(`
    select
      c.id, c.name, c.description, c.language, c.status,
      c.batch_size, c.points_per_success, c.claim_ttl_seconds, c.daily_send_limit,
      c.interval_min_seconds, c.interval_max_seconds, c.rest_after_count, c.rest_seconds,
      c.created_at, c.updated_at,
      coalesce(stats.total_numbers, 0)::int as total_numbers,
      coalesce(stats.available_numbers, 0)::int as available_numbers,
      coalesce(stats.completed_numbers, 0)::int as completed_numbers,
      coalesce(task_stats.active_tasks, 0)::int as active_tasks,
      coalesce(task_stats.success_count, 0)::int as success_count
    from campaigns c
    left join lateral (
      select
        count(*) as total_numbers,
        count(*) filter (where status = 'AVAILABLE') as available_numbers,
        count(*) filter (where status = 'COMPLETED') as completed_numbers
      from campaign_numbers
      where campaign_id = c.id
    ) stats on true
    left join lateral (
      select
        count(*) filter (where status in ('CLAIMED','RUNNING','PAUSED')) as active_tasks,
        coalesce(sum(success_count), 0) as success_count
      from task_batches
      where campaign_id = c.id
    ) task_stats on true
    order by c.created_at desc
  `);
  return result.rows;
}

export async function createCampaign(
  input: z.infer<typeof CreateCampaignSchema>,
) {
  const result = await withTransaction(async (client) => {
    const created = await client.query(
      `
        insert into campaigns (
          name,
          description,
          language,
          status,
          batch_size,
          points_per_success,
          claim_ttl_seconds,
          daily_send_limit,
          interval_min_seconds,
          interval_max_seconds,
          rest_after_count,
          rest_seconds
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        returning *
      `,
      [
        input.name,
        input.description,
        input.language,
        input.status,
        input.batchSize,
        input.pointsPerSuccess,
        input.claimTtlSeconds,
        input.dailySendLimit,
        input.intervalMinSeconds,
        input.intervalMaxSeconds,
        input.restAfterCount,
        input.restSeconds,
      ],
    );
    return created.rows[0];
  });
  return result;
}

export async function updateCampaign(
  campaignId: string,
  input: z.infer<typeof UpdateCampaignSchema>,
) {
  return withTransaction(async (client) => {
    const existing = await client.query(
      "select * from campaigns where id = $1 for update",
      [campaignId],
    );
    if (!existing.rowCount) throw new AppError("Campaign not found.", 404);
    const current = existing.rows[0];

    if (current.status !== "DRAFT") {
      for (const key of Object.keys(input)) {
        if (IMMUTABLE_AFTER_PUBLISH.has(key)) {
          throw new AppError(`Field "${key}" cannot be changed after publish.`, 409);
        }
      }
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    const push = (column: string, value: unknown) => {
      values.push(value);
      updates.push(`${column} = $${values.length}`);
    };
    if (input.name !== undefined) push("name", input.name);
    if (input.description !== undefined) push("description", input.description);
    if (input.language !== undefined) push("language", input.language);
    if (input.batchSize !== undefined) push("batch_size", input.batchSize);
    if (input.pointsPerSuccess !== undefined) push("points_per_success", input.pointsPerSuccess);
    if (input.claimTtlSeconds !== undefined) push("claim_ttl_seconds", input.claimTtlSeconds);
    if (input.dailySendLimit !== undefined) push("daily_send_limit", input.dailySendLimit);
    if (input.intervalMinSeconds !== undefined) push("interval_min_seconds", input.intervalMinSeconds);
    if (input.intervalMaxSeconds !== undefined) push("interval_max_seconds", input.intervalMaxSeconds);
    if (input.restAfterCount !== undefined) push("rest_after_count", input.restAfterCount);
    if (input.restSeconds !== undefined) push("rest_seconds", input.restSeconds);
    if (!updates.length) return { before: current, after: current };

    values.push(campaignId);
    const result = await client.query(
      `update campaigns set ${updates.join(", ")}, updated_at = now() where id = $${values.length} returning *`,
      values,
    );
    return { before: current, after: result.rows[0] };
  });
}

const STATUS_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["ACTIVE", "ENDED"],
  ACTIVE: ["PAUSED", "ENDED"],
  PAUSED: ["ACTIVE", "ENDED"],
  ENDED: [],
};

export async function changeCampaignStatus(
  campaignId: string,
  next: "ACTIVE" | "PAUSED" | "ENDED",
) {
  return withTransaction(async (client) => {
    const existing = await client.query(
      "select * from campaigns where id = $1 for update",
      [campaignId],
    );
    if (!existing.rowCount) throw new AppError("Campaign not found.", 404);
    const current = existing.rows[0];
    const allowed = STATUS_TRANSITIONS[current.status] ?? [];
    if (!allowed.includes(next)) {
      throw new AppError(`Cannot transition campaign from ${current.status} to ${next}.`, 409);
    }
    const result = await client.query(
      "update campaigns set status = $2, updated_at = now() where id = $1 returning *",
      [campaignId, next],
    );
    return { before: current, after: result.rows[0] };
  });
}

export async function getCampaignById(db: DbClient, id: string) {
  const result = await db.query("select * from campaigns where id = $1", [id]);
  return result.rows[0] ?? null;
}

export async function createContentVersion(
  db: DbClient,
  campaignId: string,
  input: z.infer<typeof CreateContentVersionSchema>,
) {
  const campaign = await db.query("select id from campaigns where id = $1", [campaignId]);
  if (!campaign.rowCount) throw new AppError("Campaign not found.", 404);

  const result = await db.query(
    `
      insert into campaign_content_versions (
        campaign_id,
        name,
        image_url,
        caption,
        link_url,
        allocation_weight,
        status
      )
      values ($1, $2, $3, $4, $5, $6, $7)
      returning *
    `,
    [
      campaignId,
      input.name,
      input.imageUrl,
      input.caption,
      input.linkUrl,
      input.allocationWeight,
      input.status,
    ],
  );
  return result.rows[0];
}

export async function updateContentVersion(
  db: DbClient,
  versionId: string,
  input: z.infer<typeof UpdateContentVersionSchema>,
) {
  const before = await db.query("select * from campaign_content_versions where id = $1", [versionId]);
  if (!before.rowCount) throw new AppError("Content version not found.", 404);

  const updates: string[] = [];
  const values: unknown[] = [];
  const push = (column: string, value: unknown) => {
    values.push(value);
    updates.push(`${column} = $${values.length}`);
  };
  if (input.name !== undefined) push("name", input.name);
  if (input.imageUrl !== undefined) push("image_url", input.imageUrl);
  if (input.caption !== undefined) push("caption", input.caption);
  if (input.linkUrl !== undefined) push("link_url", input.linkUrl);
  if (input.allocationWeight !== undefined) push("allocation_weight", input.allocationWeight);
  if (input.status !== undefined) push("status", input.status);
  if (!updates.length) return before.rows[0];

  values.push(versionId);
  const result = await db.query(
    `update campaign_content_versions set ${updates.join(", ")} where id = $${values.length} returning *`,
    values,
  );
  return { before: before.rows[0], after: result.rows[0] };
}

export async function listContentVersions(db: DbClient, campaignId: string) {
  const result = await db.query(
    `
      select *
      from campaign_content_versions
      where campaign_id = $1
      order by created_at desc, id desc
    `,
    [campaignId],
  );
  return result.rows;
}

export async function listNumberImports(db: DbClient, campaignId: string) {
  const result = await db.query(
    `
      select *
      from number_import_batches
      where campaign_id = $1
      order by created_at desc, id desc
    `,
    [campaignId],
  );
  return result.rows;
}

export async function getCampaignNumberStats(db: DbClient, campaignId: string) {
  const result = await db.query(
    `
      select
        count(*)::int as total,
        count(*) filter (where status = 'AVAILABLE')::int as available,
        count(*) filter (where status = 'RESERVED')::int as reserved,
        count(*) filter (where status = 'COMPLETED')::int as completed,
        count(*) filter (where status = 'INVALID')::int as invalid
      from campaign_numbers
      where campaign_id = $1
    `,
    [campaignId],
  );
  return result.rows[0];
}

export const ListCampaignNumbersSchema = z.object({
  status: z.enum(["AVAILABLE", "RESERVED", "COMPLETED", "INVALID"]).optional(),
  search: z.string().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function listCampaignNumbers(
  db: DbClient,
  campaignId: string,
  input: z.infer<typeof ListCampaignNumbersSchema>,
) {
  const params: unknown[] = [campaignId];
  const conditions: string[] = ["campaign_id = $1"];
  if (input.status) {
    params.push(input.status);
    conditions.push(`status = $${params.length}`);
  }
  if (input.search) {
    params.push(`%${input.search}%`);
    conditions.push(`phone_e164 like $${params.length}`);
  }
  params.push(input.limit, input.offset);
  const result = await db.query(
    `
      select id, phone_e164, country_code, status, invalid_reason, consent_source, consented_at, created_at, updated_at
      from campaign_numbers
      where ${conditions.join(" and ")}
      order by created_at desc, id desc
      limit $${params.length - 1} offset $${params.length}
    `,
    params,
  );
  const totalResult = await db.query(
    `select count(*)::int as total from campaign_numbers where ${conditions.join(" and ")}`,
    params.slice(0, params.length - 2),
  );
  return { items: result.rows, total: totalResult.rows[0].total };
}
