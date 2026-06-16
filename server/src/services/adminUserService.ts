/**
 * Admin user management service.
 *
 * Used by SUPER_ADMIN to list, create, update, disable and reset passwords for
 * other admin accounts. All mutations should be audited by the caller.
 */
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { hashPassword } from "../domain/password.js";
import { AppError } from "../http/errors.js";

export const CreateAdminUserSchema = z.object({
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(8).max(128),
  displayName: z.string().max(80).default(""),
  roleCode: z.string().min(2).max(40),
});

export const UpdateAdminUserSchema = z.object({
  displayName: z.string().max(80).optional(),
  roleCode: z.string().min(2).max(40).optional(),
  status: z.enum(["ACTIVE", "DISABLED"]).optional(),
  password: z.string().min(8).max(128).optional(),
});

export async function listAdminUsers() {
  const result = await pool.query(`
    select au.id, au.username, au.display_name, au.status,
           au.last_login_at, au.last_login_ip, au.created_at, au.updated_at,
           ar.id as role_id, ar.code as role_code, ar.name as role_name
    from admin_users au
    join admin_roles ar on ar.id = au.role_id
    order by au.created_at desc
  `);
  return result.rows;
}

export async function listAdminRoles() {
  const result = await pool.query(`
    select ar.id, ar.code, ar.name, ar.description,
           coalesce(array_agg(arp.permission_code) filter (where arp.permission_code is not null), array[]::text[]) as permissions
    from admin_roles ar
    left join admin_role_permissions arp on arp.role_id = ar.id
    group by ar.id
    order by ar.code
  `);
  return result.rows;
}

export async function createAdminUser(input: z.infer<typeof CreateAdminUserSchema>) {
  return withTransaction(async (client) => {
    const role = await client.query("select id from admin_roles where code = $1", [input.roleCode]);
    if (!role.rowCount) throw new AppError("Role not found.", 404);
    const passwordHash = await hashPassword(input.password);
    const result = await client.query(
      `
        insert into admin_users (username, password_hash, display_name, role_id)
        values ($1, $2, $3, $4)
        returning id, username, display_name, status, role_id, created_at
      `,
      [input.username, passwordHash, input.displayName, role.rows[0].id],
    ).catch((error: unknown) => {
      if (typeof error === "object" && error && (error as { code?: string }).code === "23505") {
        throw new AppError("Username already exists.", 409);
      }
      throw error;
    });
    return result.rows[0];
  });
}

export async function updateAdminUser(id: string, input: z.infer<typeof UpdateAdminUserSchema>) {
  return withTransaction(async (client) => {
    const existing = await client.query("select id from admin_users where id = $1 for update", [id]);
    if (!existing.rowCount) throw new AppError("Admin user not found.", 404);

    if (input.roleCode) {
      const role = await client.query("select id from admin_roles where code = $1", [input.roleCode]);
      if (!role.rowCount) throw new AppError("Role not found.", 404);
      await client.query("update admin_users set role_id = $2, updated_at = now() where id = $1", [id, role.rows[0].id]);
    }
    if (input.displayName !== undefined) {
      await client.query("update admin_users set display_name = $2, updated_at = now() where id = $1", [id, input.displayName]);
    }
    if (input.status) {
      await client.query("update admin_users set status = $2, updated_at = now() where id = $1", [id, input.status]);
      // Revoke active sessions on disable to log the user out everywhere.
      if (input.status === "DISABLED") {
        await client.query(
          "update admin_sessions set revoked_at = now() where admin_user_id = $1 and revoked_at is null",
          [id],
        );
      }
    }
    if (input.password) {
      const passwordHash = await hashPassword(input.password);
      await client.query(
        `update admin_users set password_hash = $2, login_failure_count = 0, locked_until = null, updated_at = now() where id = $1`,
        [id, passwordHash],
      );
    }

    const result = await client.query(
      `
        select au.id, au.username, au.display_name, au.status,
               au.last_login_at, au.last_login_ip, au.created_at, au.updated_at,
               ar.code as role_code, ar.name as role_name
        from admin_users au
        join admin_roles ar on ar.id = au.role_id
        where au.id = $1
      `,
      [id],
    );
    return result.rows[0];
  });
}
