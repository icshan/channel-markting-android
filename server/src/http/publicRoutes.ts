import { pool } from "../db/pool.js";
import { adminPageHtml } from "./adminPage.js";
import { getBearerToken, requireUser, requireUserId } from "./auth.js";
import { AppError } from "./errors.js";
import { type Router, readJson, sendBuffer, sendHtml, sendJson } from "./router.js";
import {
  LoginSchema,
  RegisterSchema,
  loginUser,
  registerUser,
  revokeSession,
} from "../services/authService.js";
import { getCampaign, listActiveCampaigns } from "../services/campaignService.js";
import { ImportNumbersSchema, importNumbers } from "../services/numberService.js";
import { listPointsLedger } from "../services/pointsService.js";
import { getPublicSettings } from "../services/settingsService.js";
import {
  ClaimTaskSchema,
  HeartbeatTaskSchema,
  PauseTaskSchema,
  ReportSendResultSchema,
  claimTask,
  getTaskItems,
  heartbeatTask,
  listTasks,
  pauseTask,
  reportSendResult,
  resumeTask,
} from "../services/taskService.js";

/**
 * End-user / Android facing routes.
 */
export function registerPublicRoutes(router: Router): void {
  router.get("/health", ({ response }) => sendJson(response, 200, { ok: true }));

  router.get("/assets/test-campaign-image.png", ({ response }) => {
    sendBuffer(response, 200, "image/png", TEST_CAMPAIGN_IMAGE_PNG);
  });

  // Legacy demo admin page; left in place per migration plan §13.
  router.get("/admin", ({ response }) => sendHtml(response, 200, adminPageHtml()));

  // Legacy probe used by /admin demo page to validate the x-admin-token header.
  router.get("/admin/session", async ({ request, response }) => {
    const { resolveAdminPrincipal } = await import("./adminMiddleware.js");
    await resolveAdminPrincipal(request);
    sendJson(response, 200, { data: { authenticated: true } });
  });

  router.post("/auth/register", async ({ request, response }) => {
    const body = RegisterSchema.parse(await readJson(request));
    sendJson(response, 201, { data: await registerUser(body) });
  });

  router.post("/auth/login", async ({ request, response }) => {
    const body = LoginSchema.parse(await readJson(request));
    sendJson(response, 200, { data: await loginUser(pool, body) });
  });

  router.get("/auth/me", async ({ request, response }) => {
    const user = await requireUser(request.headers);
    sendJson(response, 200, { data: { user } });
  });

  router.post("/auth/logout", async ({ request, response }) => {
    const token = getBearerToken(request.headers);
    if (token) await revokeSession(pool, token);
    sendJson(response, 204, {});
  });

  router.get("/campaigns", async ({ response }) => {
    sendJson(response, 200, { data: await listActiveCampaigns(pool) });
  });

  router.get("/campaigns/:id", async ({ response, params }) => {
    const campaign = await getCampaign(pool, params.id!);
    if (!campaign) throw new AppError("Campaign not found", 404);
    sendJson(response, 200, { data: campaign });
  });

  // Legacy: public number import without admin auth, kept for backwards compat
  // with existing smoke tests. New imports should use /admin/campaigns/:id/numbers/import.
  router.post("/campaigns/:id/numbers/import", async ({ request, response, params }) => {
    const body = ImportNumbersSchema.parse(await readJson(request));
    sendJson(response, 200, {
      data: await importNumbers(pool, params.id!, body),
    });
  });

  router.get("/settings", async ({ response }) => {
    sendJson(response, 200, { data: await getPublicSettings(pool) });
  });

  router.get("/tasks", async ({ request, response }) => {
    const userId = await requireUserId(request.headers);
    sendJson(response, 200, { data: await listTasks(pool, userId) });
  });

  router.get("/points/ledger", async ({ request, response }) => {
    const userId = await requireUserId(request.headers);
    sendJson(response, 200, { data: await listPointsLedger(pool, userId) });
  });

  router.post("/tasks/claim", async ({ request, response }) => {
    const userId = await requireUserId(request.headers);
    const body = ClaimTaskSchema.parse(await readJson(request));
    sendJson(response, 200, { data: await claimTask(userId, body) });
  });

  router.post("/tasks/:id/heartbeat", async ({ request, response, params }) => {
    const userId = await requireUserId(request.headers);
    const body = HeartbeatTaskSchema.parse(await readJson(request));
    sendJson(response, 200, {
      data: await heartbeatTask(userId, params.id!, body),
    });
  });

  router.post("/tasks/:id/pause", async ({ request, response, params }) => {
    const userId = await requireUserId(request.headers);
    const body = PauseTaskSchema.parse(await readJson(request));
    sendJson(response, 200, {
      data: await pauseTask(userId, params.id!, body),
    });
  });

  router.post("/tasks/:id/resume", async ({ request, response, params }) => {
    const userId = await requireUserId(request.headers);
    sendJson(response, 200, { data: await resumeTask(userId, params.id!) });
  });

  router.get("/tasks/:id/items", async ({ request, response, params }) => {
    const userId = await requireUserId(request.headers);
    sendJson(response, 200, {
      data: await getTaskItems(pool, userId, params.id!),
    });
  });

  router.post("/send-results", async ({ request, response }) => {
    const userId = await requireUserId(request.headers);
    const body = ReportSendResultSchema.parse(await readJson(request));
    sendJson(response, 200, { data: await reportSendResult(userId, body) });
  });
}

const TEST_CAMPAIGN_IMAGE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64",
);
