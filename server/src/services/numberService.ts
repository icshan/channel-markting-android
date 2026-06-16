import { z } from "zod";
import type { DbClient } from "../db/pool.js";
import { countryCodeFromE164, normalizePhone, phoneHash } from "../domain/phone.js";
import { AppError } from "../http/errors.js";

export const ImportNumbersSchema = z.object({
  name: z.string().max(120).default(""),
  source: z.string().max(80).default("admin-json"),
  numbers: z.array(
    z.object({
      phone: z.string().min(1),
      consentSource: z.string().min(1).default("manual-import"),
      consentedAt: z.string().datetime().optional(),
    }),
  ).min(1).max(5000),
});

export async function importNumbers(
  db: DbClient,
  campaignId: string,
  input: z.infer<typeof ImportNumbersSchema>,
) {
  const campaign = await db.query("select id from campaigns where id = $1", [campaignId]);
  if (!campaign.rowCount) throw new AppError("Campaign not found.", 404);

  let accepted = 0;
  let duplicate = 0;
  let failed = 0;
  const errorSamples: Array<{ phone: string; error: string }> = [];

  for (const row of input.numbers) {
    try {
      const phoneE164 = normalizePhone(row.phone);
      const result = await db.query(
        `
          insert into campaign_numbers (
            campaign_id,
            phone_e164,
            phone_hash,
            country_code,
            consent_source,
            consented_at
          )
          values ($1, $2, $3, $4, $5, $6)
          on conflict (campaign_id, phone_hash) do nothing
        `,
        [
          campaignId,
          phoneE164,
          phoneHash(phoneE164),
          countryCodeFromE164(phoneE164),
          row.consentSource,
          row.consentedAt ?? new Date().toISOString(),
        ],
      );
      if (result.rowCount === 1) accepted += 1;
      else duplicate += 1;
    } catch (error) {
      failed += 1;
      if (errorSamples.length < 20) {
        errorSamples.push({
          phone: row.phone,
          error: error instanceof Error ? error.message : "Unknown import error.",
        });
      }
    }
  }

  const importBatch = await db.query(
    `
      insert into number_import_batches (
        campaign_id,
        name,
        source,
        total_count,
        accepted_count,
        duplicate_count,
        failed_count,
        error_samples
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8)
      returning *
    `,
    [
      campaignId,
      input.name,
      input.source,
      input.numbers.length,
      accepted,
      duplicate,
      failed,
      errorSamples,
    ],
  );

  return {
    accepted,
    duplicate,
    failed,
    total: input.numbers.length,
    importBatch: importBatch.rows[0],
  };
}
