import { z } from "zod";
import { pool } from "../db/pool.js";
import { getUserByToken } from "../services/authService.js";
import { AppError } from "./errors.js";

const UserIdSchema = z.string().uuid();

export function getBearerToken(headers: Record<string, string | string[] | undefined>): string | null {
  const value = headers.authorization;
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw?.startsWith("Bearer ")) return null;
  return raw.slice("Bearer ".length).trim() || null;
}

export async function requireUser(headers: Record<string, string | string[] | undefined>) {
  const token = getBearerToken(headers);
  if (!token) throw new AppError("Missing bearer token.", 401);
  const user = await getUserByToken(pool, token);
  if (!user) throw new AppError("Invalid or expired bearer token.", 401);
  if (user.status !== "ACTIVE") throw new AppError("User is not active.", 403);
  return user;
}

export async function requireUserId(
  headers: Record<string, string | string[] | undefined>,
): Promise<string> {
  const token = getBearerToken(headers);
  if (token) {
    const user = await getUserByToken(pool, token);
    if (!user) throw new AppError("Invalid or expired bearer token.", 401);
    return user.id;
  }

  // Development fallback keeps older smoke-test scripts usable until Android
  // fully switches to Authorization headers.
  const value = headers["x-user-id"];
  const raw = Array.isArray(value) ? value[0] : value;
  return UserIdSchema.parse(raw ?? "00000000-0000-0000-0000-000000000001");
}
