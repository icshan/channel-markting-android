import type { IncomingMessage } from "node:http";
import { config } from "../config.js";
import { AppError } from "./errors.js";
import {
  type AdminPrincipal,
  getAdminBySessionToken,
} from "../services/adminAuthService.js";

/**
 * Resolve the bearer or `x-admin-token` header into an authenticated admin
 * principal.
 *
 * For backwards compatibility with the legacy /admin demo page we still accept
 * `x-admin-token: <ADMIN_API_TOKEN>` and surface a synthetic SUPER_ADMIN
 * principal. New clients (admin-web) MUST use the `Authorization: Bearer`
 * scheme returned by `/admin/auth/login`.
 */
export async function resolveAdminPrincipal(
  request: IncomingMessage,
): Promise<AdminPrincipal> {
  const authHeader = request.headers.authorization;
  const bearer = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (bearer && bearer.startsWith("Bearer ")) {
    const token = bearer.slice("Bearer ".length).trim();
    if (!token) throw new AppError("Missing admin bearer token.", 401);
    const principal = await getAdminBySessionToken(token);
    if (!principal) throw new AppError("Admin session is invalid or expired.", 401);
    return principal;
  }

  const legacyHeader = request.headers["x-admin-token"];
  const legacy = Array.isArray(legacyHeader) ? legacyHeader[0] : legacyHeader;
  if (legacy && legacy === config.ADMIN_API_TOKEN) {
    return {
      id: "00000000-0000-0000-0000-000000000000",
      sessionId: "legacy",
      username: "legacy-token",
      displayName: "Legacy admin token",
      status: "ACTIVE",
      roleId: "00000000-0000-0000-0000-000000000000",
      roleCode: "SUPER_ADMIN",
      roleName: "Super administrator (legacy token)",
      permissions: ["*"],
    };
  }

  throw new AppError("Admin authentication required.", 401);
}

export function requirePermission(principal: AdminPrincipal, code: string): void {
  if (principal.permissions.includes("*")) return;
  if (principal.permissions.includes(code)) return;
  throw new AppError(`Missing permission: ${code}`, 403);
}

export function clientIp(request: IncomingMessage): string | null {
  const forwarded = request.headers["x-forwarded-for"];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (value) return value.split(",")[0]!.trim();
  return request.socket.remoteAddress ?? null;
}

export function userAgent(request: IncomingMessage): string | null {
  const ua = request.headers["user-agent"];
  return Array.isArray(ua) ? ua[0] ?? null : ua ?? null;
}

export function adminAuditContext(
  request: IncomingMessage,
  principal: AdminPrincipal,
) {
  return {
    adminUserId: principal.sessionId === "legacy" ? null : principal.id,
    adminUsername: principal.username,
    ipAddress: clientIp(request),
    userAgent: userAgent(request),
  };
}

// Re-export for legacy import path used elsewhere in the codebase.
export type { AdminPrincipal };
