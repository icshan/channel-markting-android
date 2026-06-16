import { z } from "zod";
import type { DbClient } from "../db/pool.js";
import { withTransaction } from "../db/pool.js";
import { hashPassword, verifyPassword } from "../domain/password.js";
import { createSessionToken, hashToken } from "../domain/token.js";
import { AppError } from "../http/errors.js";

const UsernameSchema = z.string()
  .min(3)
  .max(32)
  .regex(/^[a-zA-Z0-9_]+$/, "Username may contain letters, numbers and underscores.");

export const RegisterSchema = z.object({
  username: UsernameSchema,
  password: z.string().min(8).max(128),
});

export const LoginSchema = RegisterSchema;

const SESSION_TTL_DAYS = 30;

export async function registerUser(input: z.infer<typeof RegisterSchema>) {
  const passwordHash = await hashPassword(input.password);
  return withTransaction(async (client) => {
    const result = await client.query(
      `
        insert into users (username, password_hash)
        values ($1, $2)
        returning id, username, status, points_balance, created_at
      `,
      [input.username, passwordHash],
    ).catch((error: any) => {
      if (error?.code === "23505") {
        throw new AppError("Username already exists.", 409);
      }
      throw error;
    });
    const user = result.rows[0];
    const session = await createSession(client, user.id);
    return { user, ...session };
  });
}

export async function loginUser(db: DbClient, input: z.infer<typeof LoginSchema>) {
  const result = await db.query(
    `
      select id, username, password_hash, status, points_balance, created_at
      from users
      where username = $1
    `,
    [input.username],
  );
  const user = result.rows[0];
  if (!user || !(await verifyPassword(input.password, user.password_hash))) {
    throw new AppError("Invalid username or password.", 401);
  }
  if (user.status !== "ACTIVE") {
    throw new AppError("User is not active.", 403);
  }
  const session = await createSession(db, user.id);
  return {
    user: sanitizeUser(user),
    ...session,
  };
}

export async function getUserByToken(db: DbClient, token: string) {
  const result = await db.query(
    `
      select
        u.id,
        u.username,
        u.status,
        u.points_balance,
        u.claim_suspended_until,
        u.created_at,
        s.id as session_id
      from user_sessions s
      join users u on u.id = s.user_id
      where s.token_hash = $1
        and s.revoked_at is null
        and s.expires_at > now()
    `,
    [hashToken(token)],
  );
  return result.rows[0] ?? null;
}

export async function revokeSession(db: DbClient, token: string): Promise<void> {
  await db.query(
    `
      update user_sessions
      set revoked_at = now()
      where token_hash = $1 and revoked_at is null
    `,
    [hashToken(token)],
  );
}

async function createSession(db: DbClient, userId: string) {
  const token = createSessionToken();
  const result = await db.query(
    `
      insert into user_sessions (user_id, token_hash, expires_at)
      values ($1, $2, now() + ($3 || ' days')::interval)
      returning expires_at
    `,
    [userId, hashToken(token), SESSION_TTL_DAYS],
  );
  return {
    token,
    expiresAt: result.rows[0].expires_at,
  };
}

function sanitizeUser(user: any) {
  const { password_hash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

