import type { DbClient } from "../db/pool.js";

export async function listPointsLedger(db: DbClient, userId: string) {
  const result = await db.query(
    `
      select
        id,
        entry_type,
        amount,
        balance_after,
        task_item_id,
        description,
        created_at
      from points_ledger
      where user_id = $1
      order by created_at desc, id desc
      limit 200
    `,
    [userId],
  );
  return result.rows;
}

