import { z } from "zod";
import { pool } from "../db/pool.js";
import { AppError } from "./errors.js";
import {
  adminAuditContext,
  clientIp,
  requirePermission,
  resolveAdminPrincipal,
  userAgent,
} from "./adminMiddleware.js";
import { type Router, readJson, sendJson } from "./router.js";
import {
  AdminLoginSchema,
  loginAdmin,
  logoutAdmin,
} from "../services/adminAuthService.js";
import {
  CreateCampaignSchema,
  CreateContentVersionSchema,
  ListCampaignNumbersSchema,
  UpdateCampaignSchema,
  UpdateContentVersionSchema,
  changeCampaignStatus,
  createCampaign,
  createContentVersion,
  getCampaignById,
  getCampaignNumberStats,
  listCampaignNumbers,
  listCampaigns,
  listContentVersions,
  listNumberImports,
  updateCampaign,
  updateContentVersion,
} from "../services/adminService.js";
import { ImportNumbersSchema, importNumbers } from "../services/numberService.js";
import {
  UpdateSystemSettingsSchema,
  getPublicSettings,
  updateSystemSettings,
} from "../services/settingsService.js";
import {
  ListAdminTasksSchema,
  adminStopTask,
  getAdminTaskDetail,
  listAdminTasks,
} from "../services/adminTaskService.js";
import {
  AdjustPointsSchema,
  ListUserPointsSchema,
  ListUsersSchema,
  SuspendUserClaimSchema,
  UpdateUserStatusSchema,
  adjustUserPoints,
  getUserDetail,
  listUserPoints,
  listUsers,
  suspendUserClaim,
  updateUserStatus,
} from "../services/adminUserAccountService.js";
import {
  CreateAdminUserSchema,
  UpdateAdminUserSchema,
  createAdminUser,
  listAdminRoles,
  listAdminUsers,
  updateAdminUser,
} from "../services/adminUserService.js";
import {
  ListAuditLogsSchema,
  recordAudit,
} from "../services/auditService.js";

/**
 * Wire up all /admin/* routes.
 *
 * Auth model:
 *   - POST /admin/auth/login is public (rate-limited later); everything else
 *     resolves an admin principal via Bearer token (or the legacy
 *     x-admin-token header) and checks per-route permissions.
 *
 * Auditing:
 *   - Every mutation calls recordAudit() with before/after snapshots.
 *   - Login attempts (success + failure) are also audited at this layer so
 *     that repeated failures show up in the audit feed.
 */
export function registerAdminRoutes(router: Router): void {
  router.post("/admin/auth/login", async ({ request, response }) => {
    const body = AdminLoginSchema.parse(await readJson(request));
    try {
      const result = await loginAdmin(body, {
        ip: clientIp(request) ?? undefined,
        userAgent: userAgent(request) ?? undefined,
      });
      await recordAudit({
        adminUserId: result.admin.id,
        adminUsername: result.admin.username,
        action: "admin.login",
        resourceType: "admin_user",
        resourceId: result.admin.id,
        ipAddress: clientIp(request),
        userAgent: userAgent(request),
        success: true,
      });
      sendJson(response, 200, { data: result });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Login failed.";
      await recordAudit({
        adminUserId: null,
        adminUsername: body.username,
        action: "admin.login",
        resourceType: "admin_user",
        resourceId: null,
        ipAddress: clientIp(request),
        userAgent: userAgent(request),
        success: false,
        failureReason: reason,
      });
      throw error;
    }
  });

  router.post("/admin/auth/logout", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    const auth = request.headers.authorization;
    const bearer = Array.isArray(auth) ? auth[0] : auth;
    if (bearer?.startsWith("Bearer ")) {
      await logoutAdmin(bearer.slice("Bearer ".length).trim());
    }
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "admin.logout",
      resourceType: "admin_user",
      resourceId: principal.id,
    });
    sendJson(response, 204, {});
  });

  router.get("/admin/auth/me", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    sendJson(response, 200, {
      data: {
        id: principal.id,
        username: principal.username,
        displayName: principal.displayName,
        roleCode: principal.roleCode,
        roleName: principal.roleName,
        permissions: principal.permissions,
      },
    });
  });

  // --------------------- Campaign management ---------------------

  router.get("/admin/campaigns", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:view");
    sendJson(response, 200, { data: await listCampaigns(pool) });
  });

  router.post("/admin/campaigns", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:create");
    const body = CreateCampaignSchema.parse(await readJson(request));
    const created = await createCampaign(body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "campaign.create",
      resourceType: "campaign",
      resourceId: created.id,
      afterSnapshot: created,
    });
    sendJson(response, 201, { data: created });
  });

  router.get("/admin/campaigns/:id", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:view");
    const campaign = await getCampaignById(pool, params.id!);
    if (!campaign) throw new AppError("Campaign not found.", 404);
    sendJson(response, 200, { data: campaign });
  });

  router.patch("/admin/campaigns/:id", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:update");
    const body = UpdateCampaignSchema.parse(await readJson(request));
    const result = await updateCampaign(params.id!, body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "campaign.update",
      resourceType: "campaign",
      resourceId: params.id!,
      beforeSnapshot: result.before,
      afterSnapshot: result.after,
    });
    sendJson(response, 200, { data: result.after });
  });

  router.post("/admin/campaigns/:id/publish", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:publish");
    const result = await changeCampaignStatus(params.id!, "ACTIVE");
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "campaign.publish",
      resourceType: "campaign",
      resourceId: params.id!,
      beforeSnapshot: { status: result.before.status },
      afterSnapshot: { status: result.after.status },
    });
    sendJson(response, 200, { data: result.after });
  });

  router.post("/admin/campaigns/:id/pause", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:pause");
    const result = await changeCampaignStatus(params.id!, "PAUSED");
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "campaign.pause",
      resourceType: "campaign",
      resourceId: params.id!,
      beforeSnapshot: { status: result.before.status },
      afterSnapshot: { status: result.after.status },
    });
    sendJson(response, 200, { data: result.after });
  });

  router.post("/admin/campaigns/:id/end", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:pause");
    const result = await changeCampaignStatus(params.id!, "ENDED");
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "campaign.end",
      resourceType: "campaign",
      resourceId: params.id!,
      beforeSnapshot: { status: result.before.status },
      afterSnapshot: { status: result.after.status },
    });
    sendJson(response, 200, { data: result.after });
  });

  // --------------------- Content versions ---------------------

  router.get("/admin/campaigns/:id/content-versions", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "campaign:view");
    sendJson(response, 200, {
      data: await listContentVersions(pool, params.id!),
    });
  });

  router.post("/admin/campaigns/:id/content-versions", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "content:create");
    const body = CreateContentVersionSchema.parse(await readJson(request));
    const created = await createContentVersion(pool, params.id!, body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "content_version.create",
      resourceType: "content_version",
      resourceId: created.id,
      afterSnapshot: created,
    });
    sendJson(response, 201, { data: created });
  });

  router.patch("/admin/content-versions/:versionId", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "content:update");
    const body = UpdateContentVersionSchema.parse(await readJson(request));
    const result = await updateContentVersion(pool, params.versionId!, body);
    if ("after" in (result as object)) {
      const r = result as { before: unknown; after: unknown };
      await recordAudit({
        ...adminAuditContext(request, principal),
        action: "content_version.update",
        resourceType: "content_version",
        resourceId: params.versionId!,
        beforeSnapshot: r.before,
        afterSnapshot: r.after,
      });
      sendJson(response, 200, { data: r.after });
      return;
    }
    sendJson(response, 200, { data: result });
  });

  // --------------------- Number pool ---------------------

  router.get("/admin/campaigns/:id/numbers", async ({ request, response, params, query }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "number:view");
    const filter = ListCampaignNumbersSchema.parse(query);
    sendJson(response, 200, {
      data: await listCampaignNumbers(pool, params.id!, filter),
    });
  });

  router.get("/admin/campaigns/:id/number-imports", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "number:view");
    sendJson(response, 200, {
      data: {
        stats: await getCampaignNumberStats(pool, params.id!),
        imports: await listNumberImports(pool, params.id!),
      },
    });
  });

  router.post("/admin/campaigns/:id/numbers/import", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "number:import");
    const body = ImportNumbersSchema.parse(await readJson(request));
    const result = await importNumbers(pool, params.id!, body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "number.import",
      resourceType: "campaign",
      resourceId: params.id!,
      afterSnapshot: {
        accepted: result.accepted,
        duplicate: result.duplicate,
        failed: result.failed,
        total: result.total,
        importBatchId: result.importBatch.id,
      },
    });
    sendJson(response, 200, { data: result });
  });

  // --------------------- Tasks ---------------------

  router.get("/admin/tasks", async ({ request, response, query }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "task:view");
    const filter = ListAdminTasksSchema.parse(query);
    sendJson(response, 200, { data: await listAdminTasks(filter) });
  });

  router.get("/admin/tasks/:id", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "task:view");
    sendJson(response, 200, { data: await getAdminTaskDetail(params.id!) });
  });

  const StopTaskSchema = z.object({ reason: z.string().min(1).max(200).default("ADMIN_STOP") });
  router.post("/admin/tasks/:id/stop", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "task:stop");
    const body = StopTaskSchema.parse(await readJson(request));
    const result = await adminStopTask(params.id!, body.reason);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "task.stop",
      resourceType: "task",
      resourceId: params.id!,
      beforeSnapshot: { status: result.before.status },
      afterSnapshot: { status: result.after.status, reason: body.reason },
    });
    sendJson(response, 200, { data: result.after });
  });

  // --------------------- Users / points ---------------------

  router.get("/admin/users", async ({ request, response, query }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "user:view");
    const filter = ListUsersSchema.parse(query);
    sendJson(response, 200, { data: await listUsers(filter) });
  });

  router.get("/admin/users/:id", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "user:view");
    sendJson(response, 200, { data: await getUserDetail(params.id!) });
  });

  router.post("/admin/users/:id/status", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "user:manage");
    const body = UpdateUserStatusSchema.parse(await readJson(request));
    const result = await updateUserStatus(params.id!, body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "user.status",
      resourceType: "user",
      resourceId: params.id!,
      beforeSnapshot: result.before,
      afterSnapshot: result.after,
    });
    sendJson(response, 200, { data: result.after });
  });

  router.post("/admin/users/:id/suspend", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "user:manage");
    const body = SuspendUserClaimSchema.parse(await readJson(request));
    const result = await suspendUserClaim(params.id!, body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "user.suspend_claim",
      resourceType: "user",
      resourceId: params.id!,
      beforeSnapshot: result.before,
      afterSnapshot: result.after,
    });
    sendJson(response, 200, { data: result.after });
  });

  router.get("/admin/users/:id/points", async ({ request, response, params, query }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "points:view");
    const filter = ListUserPointsSchema.parse(query);
    sendJson(response, 200, { data: await listUserPoints(params.id!, filter) });
  });

  router.post("/admin/users/:id/points/adjust", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "points:adjust");
    const body = AdjustPointsSchema.parse(await readJson(request));
    const ledger = await adjustUserPoints(params.id!, body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "points.adjust",
      resourceType: "user",
      resourceId: params.id!,
      afterSnapshot: ledger,
    });
    sendJson(response, 200, { data: ledger });
  });

  // --------------------- Settings ---------------------

  router.get("/admin/settings", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "settings:view");
    sendJson(response, 200, { data: await getPublicSettings(pool) });
  });

  router.post("/admin/settings", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "settings:update");
    const before = await getPublicSettings(pool);
    const body = UpdateSystemSettingsSchema.parse(await readJson(request));
    const after = await updateSystemSettings(body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "settings.update",
      resourceType: "settings",
      resourceId: "public_settings",
      beforeSnapshot: before,
      afterSnapshot: after,
    });
    sendJson(response, 200, { data: after });
  });

  // --------------------- Admin users management ---------------------

  router.get("/admin/admin-users", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "admin:user_manage");
    sendJson(response, 200, { data: await listAdminUsers() });
  });

  router.get("/admin/admin-roles", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "admin:user_manage");
    sendJson(response, 200, { data: await listAdminRoles() });
  });

  router.post("/admin/admin-users", async ({ request, response }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "admin:user_manage");
    const body = CreateAdminUserSchema.parse(await readJson(request));
    const created = await createAdminUser(body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "admin_user.create",
      resourceType: "admin_user",
      resourceId: created.id,
      afterSnapshot: { id: created.id, username: created.username, roleCode: body.roleCode },
    });
    sendJson(response, 201, { data: created });
  });

  router.patch("/admin/admin-users/:id", async ({ request, response, params }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "admin:user_manage");
    const body = UpdateAdminUserSchema.parse(await readJson(request));
    const updated = await updateAdminUser(params.id!, body);
    await recordAudit({
      ...adminAuditContext(request, principal),
      action: "admin_user.update",
      resourceType: "admin_user",
      resourceId: params.id!,
      afterSnapshot: { ...body, password: body.password ? "***" : undefined },
    });
    sendJson(response, 200, { data: updated });
  });

  // --------------------- Audit logs ---------------------

  router.get("/admin/audit-logs", async ({ request, response, query }) => {
    const principal = await resolveAdminPrincipal(request);
    requirePermission(principal, "audit:view");
    const filter = ListAuditLogsSchema.parse(query);
    const { listAuditLogs } = await import("../services/auditService.js");
    sendJson(response, 200, { data: await listAuditLogs(filter) });
  });
}
