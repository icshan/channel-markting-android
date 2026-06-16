import { z } from "zod";
import { withTransaction, type DbClient } from "../db/pool.js";

const DEFAULT_PUBLIC_SETTINGS = {
  globalStopSending: false,
  apkUpdate: {
    latestVersionCode: 1,
    latestVersionName: "0.1.0",
    downloadUrl: "",
    releaseNotes: "",
    forceUpdate: false,
    minSupportedVersionCode: 1,
  },
};

export const UpdateSystemSettingsSchema = z.object({
  globalStopSending: z.boolean().optional(),
  apkUpdate: z.object({
    latestVersionCode: z.number().int().positive().optional(),
    latestVersionName: z.string().max(40).optional(),
    downloadUrl: z.string().url().or(z.literal("")).optional(),
    releaseNotes: z.string().max(4000).optional(),
    forceUpdate: z.boolean().optional(),
    minSupportedVersionCode: z.number().int().positive().optional(),
  }).optional(),
});

export async function getPublicSettings(db: DbClient) {
  const result = await db.query(
    "select value from system_settings where key = 'public_settings'",
  );
  return {
    ...DEFAULT_PUBLIC_SETTINGS,
    ...(result.rows[0]?.value ?? {}),
    apkUpdate: {
      ...DEFAULT_PUBLIC_SETTINGS.apkUpdate,
      ...(result.rows[0]?.value?.apkUpdate ?? {}),
    },
  };
}

export async function updateSystemSettings(
  input: z.infer<typeof UpdateSystemSettingsSchema>,
) {
  return withTransaction(async (client) => {
    const current = await getPublicSettings(client);
    const next = {
      ...current,
      ...input,
      apkUpdate: {
        ...current.apkUpdate,
        ...(input.apkUpdate ?? {}),
      },
    };

    const result = await client.query(
      `
        insert into system_settings (key, value, updated_at)
        values ('public_settings', $1, now())
        on conflict (key)
        do update set value = excluded.value, updated_at = now()
        returning value
      `,
      [next],
    );

    if (input.globalStopSending === true) {
      await stopOpenTasks(client);
    }

    return result.rows[0].value;
  });
}

export async function isGlobalStopSendingEnabled(db: DbClient) {
  const settings = await getPublicSettings(db);
  return settings.globalStopSending === true;
}

async function stopOpenTasks(db: DbClient) {
  const stopped = await db.query(`
    update task_batches
    set status = 'STOPPED',
        pause_reason = 'GLOBAL_STOP',
        updated_at = now()
    where status in ('CLAIMED', 'RUNNING', 'PAUSED')
    returning id
  `);

  for (const row of stopped.rows) {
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
      [row.id],
    );

    await db.query(
      `
        update task_items
        set status = 'RELEASED',
            updated_at = now()
        where task_batch_id = $1
          and status in ('PENDING', 'RUNNING', 'FAILED')
      `,
      [row.id],
    );
  }
}
