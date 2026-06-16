import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  // Legacy token used by the demo /admin page; kept until admin-web fully replaces it.
  ADMIN_API_TOKEN: z.string().min(8).default("dev-admin-token"),
  EVIDENCE_SIGNING_SECRET: z.string().min(16).default("dev-evidence-secret"),
  APP_BUSINESS_TIMEZONE: z.string().default("UTC"),
  // Bootstrap admin (created on first startup if no SUPER_ADMIN exists).
  ADMIN_BOOTSTRAP_USERNAME: z.string().min(3).max(32).default("admin"),
  ADMIN_BOOTSTRAP_PASSWORD: z.string().min(8).max(128).default("changeme123"),
  // Admin session lifetime, in hours.
  ADMIN_SESSION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 30).default(12),
  // Login lockout policy.
  ADMIN_LOGIN_MAX_FAILURES: z.coerce.number().int().positive().max(50).default(5),
  ADMIN_LOGIN_LOCK_MINUTES: z.coerce.number().int().positive().max(24 * 60).default(15),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export const config: AppConfig = EnvSchema.parse(process.env);
