import type { DbClient } from "../db/pool.js";

export async function listActiveCampaigns(db: DbClient) {
  const result = await db.query(`
    select
      c.id,
      c.name,
      c.description,
      c.language,
      c.status,
      c.batch_size,
      c.points_per_success,
      c.claim_ttl_seconds,
      coalesce(count(n.id) filter (where n.status = 'AVAILABLE'), 0)::int as available_numbers
    from campaigns c
    left join campaign_numbers n on n.campaign_id = c.id
    where c.status = 'ACTIVE'
    group by c.id
    order by c.created_at desc
  `);
  return result.rows;
}

export async function getCampaign(db: DbClient, id: string) {
  const result = await db.query(
    `
      select
        c.*,
        coalesce(count(n.id) filter (where n.status = 'AVAILABLE'), 0)::int as available_numbers
      from campaigns c
      left join campaign_numbers n on n.campaign_id = c.id
      where c.id = $1
      group by c.id
    `,
    [id],
  );
  return result.rows[0] ?? null;
}

