/**
 * Admin authentication service.
 *
 * Implements:
 *   - admin login with password hash + login failure lockout
 *   - DB-backed session token (sha256 stored, plain returned to client)
 *   - bootstrap of a SUPER_ADMIN account on first startup
 *   - role + permission lookup used by the permission middleware
 */
import { z } from "zod";
import { config } from "../config.js";
import { pool, withTransaction, type DbClient } from "../db/pool.js";
import { hashPassword, verifyPassword } from "../domain/password.js";
import { createSessionToken, hashToken } from "../domain/token.js";
import { AppError } from "../http/errors.js";

export const AdminLoginSchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(1).max(128),
});

export type AdminPrincipal = {
  id: string;
  username: string;
  displayName: string;
  status: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  permissions: string[];
  sessionId: string;
};

export type AdminLoginResult = {
  token: string;
  expiresAt: Date;
  admin: Omit<AdminPrincipal, "sessionId">;
};

export async function bootstrapSuperAdmin(): Promise<void> {
  // Idempotent: only create the seed SUPER_ADMIN if no admin exists yet.
  const existing = await pool.query("select 1 from admin_users limit 1");
  if (existing.rowCount) return;

  const role = await pool.query(
    "select id from admin_roles where code = 'SUPER_ADMIN' limit 1",
  );
  if (!role.rowCount) {
    throw new Error("SUPER_ADMIN role missing; run migrations first.");
  }
  const passwordHash = await hashPassword(config.ADMIN_BOOTSTRAP_PASSWORD);
  await pool.query(
    `
      insert into admin_users (username, password_hash, display_name, role_id)
      values ($1, $2, $3, $4)
    `,
    [
      config.ADMIN_BOOTSTRAP_USERNAME,
      passwordHash,
      "Bootstrap admin",
      role.rows[0].id,
    ],
  );
  console.log(
    `[admin] Bootstrapped SUPER_ADMIN account "${config.ADMIN_BOOTSTRAP_USERNAME}". Change its password immediately.`,
  );
}

export async function loginAdmin(
  input: z.infer<typeof AdminLoginSchema>,
  context: { ip?: string; userAgent?: string } = {},
): Promise<AdminLoginResult> {
  return withTransaction(async (client) => {
    const result = await client.query(
      `
        select au.id, au.username, au.password_hash, au.display_name, au.status,
               au.login_failure_count, au.locked_until,
               au.role_id, ar.code as role_code, ar.name as role_name
        from admin_users au
        join admin_roles ar on ar.id = au.role_id
        where au.username = $1
        for update
      `,
      [input.username],
    );
    const admin = result.rows[0];
    if (!admin) {
      throw new AppError("Invalid username or password.", 401);
    }
    if (admin.status !== "ACTIVE") {
      throw new AppError("Admin account is disabled.", 403);
    }
    if (admin.locked_until && new Date(admin.locked_until) > new Date()) {
      throw new AppError("Account is temporarily locked. Try again later.", 423);
    }

    const ok = await verifyPassword(input.password, admin.password_hash);
    if (!ok) {
      const nextFailures = admin.login_failure_count + 1;
      const shouldLock = nextFailures >= config.ADMIN_LOGIN_MAX_FAILURES;
      await client.query(
        `
          update admin_users
          set login_failure_count = $2,
              locked_until = case when $3::boolean
                then now() + ($4 || ' minutes')::interval
                else locked_until end,
              updated_at = now()
          where id = $1
        `,
        [admin.id, shouldLock ? 0 : nextFailures, shouldLock, config.ADMIN_LOGIN_LOCK_MINUTES],
      );
      throw new AppError("Invalid username or password.", 401);
    }

    // Reset failure counters and record login.
    await client.query(
      `
        update admin_users
        set login_failure_count = 0,
            locked_until = null,
            last_login_at = now(),
            last_login_ip = $2,
            updated_at = now()
        where id = $1
      `,
      [admin.id, context.ip ?? null],
    );

    const token = createSessionToken();
    const sessionResult = await client.query(
      `
        insert into admin_sessions (admin_user_id, token_hash, ip_address, user_agent, expires_at)
        values ($1, $2, $3, $4, now() + ($5 || ' hours')::interval)
        returning expires_at
      `,
      [
        admin.id,
        hashToken(token),
        context.ip ?? null,
        context.userAgent ?? null,
        config.ADMIN_SESSION_TTL_HOURS,
      ],
    );

    const permissions = await loadPermissions(client, admin.role_id);
    return {
      token,
      expiresAt: sessionResult.rows[0].expires_at,
      admin: {
        id: admin.id,
        username: admin.username,
        displayName: admin.display_name,
        status: admin.status,
        roleId: admin.role_id,
        roleCode: admin.role_code,
        roleName: admin.role_name,
        permissions,
      },
    };
  });
}

export async function logoutAdmin(token: string): Promise<void> {
  await pool.query(
    `update admin_sessions set revoked_at = now()
     where token_hash = $1 and revoked_at is null`,
    [hashToken(token)],
  );
}

export async function getAdminBySessionToken(
  token: string,
): Promise<AdminPrincipal | null> {
  const result = await pool.query(
    `
      select s.id as session_id,
             au.id, au.username, au.display_name, au.status,
             au.role_id, ar.code as role_code, ar.name as role_name
      from admin_sessions s
      join admin_users au on au.id = s.admin_user_id
      join admin_roles ar on ar.id = au.role_id
      where s.token_hash = $1
        and s.revoked_at is null
        and s.expires_at > now()
    `,
    [hashToken(token)],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.status !== "ACTIVE") return null;

  const permissions = await loadPermissions(pool, row.role_id);
  return {
    sessionId: row.session_id,
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    status: row.status,
    roleId: row.role_id,
    roleCode: row.role_code,
    roleName: row.role_name,
    permissions,
  };
}

async function loadPermissions(db: DbClient, roleId: string): Promise<string[]> {
  const result = await db.query(
    `select permission_code from admin_role_permissions where role_id = $1`,
    [roleId],
  );
  return result.rows.map((row) => row.permission_code);
}
