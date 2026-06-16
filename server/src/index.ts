/**
 * Server entry point.
 *
 * Wires the small HTTP router with public + admin routes, performs the admin
 * bootstrap on startup, and starts listening. The pre-existing demo /admin
 * HTML page is kept as a legacy verification tool; the production admin lives
 * in admin-web/ and talks to /admin/* JSON APIs.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { URL } from "node:url";
import { ZodError } from "zod";
import { config } from "./config.js";
import { AppError } from "./http/errors.js";
import { Router, queryFromUrl, sendJson } from "./http/router.js";
import { registerAdminRoutes } from "./http/adminRoutes.js";
import { registerPublicRoutes } from "./http/publicRoutes.js";
import { bootstrapSuperAdmin } from "./services/adminAuthService.js";

const router = new Router();
registerPublicRoutes(router);
registerAdminRoutes(router);

const server = createServer(async (request, response) => {
  try {
    await handleRequest(request, response);
  } catch (error) {
    sendError(response, error);
  }
});

async function start() {
  // First-boot only: ensure a SUPER_ADMIN exists so admin-web can log in.
  try {
    await bootstrapSuperAdmin();
  } catch (error) {
    console.error("[admin] Failed to bootstrap admin user:", error);
  }
  server.listen(config.PORT, "0.0.0.0", () => {
    console.log(`Server listening on ${config.PORT}`);
  });
}

start();

async function handleRequest(request: IncomingMessage, response: ServerResponse) {
  setCorsHeaders(response);
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  const method = request.method ?? "GET";
  const matched = router.match(method, url.pathname);
  if (!matched) throw new AppError("Not found", 404);
  await matched.handler({
    request,
    response,
    url,
    method,
    params: matched.params,
    query: queryFromUrl(url),
  });
}

function sendError(response: ServerResponse, error: unknown) {
  if (error instanceof AppError) {
    return sendJson(response, error.statusCode, { error: error.message });
  }
  if (error instanceof ZodError) {
    return sendJson(response, 400, { error: "Invalid request payload.", details: error.issues });
  }
  if (error instanceof SyntaxError) {
    return sendJson(response, 400, { error: "Invalid JSON payload." });
  }
  if (error instanceof Error) {
    return sendJson(response, 500, { error: error.message });
  }
  return sendJson(response, 500, { error: "Internal server error" });
}

function setCorsHeaders(response: ServerResponse) {
  response.setHeader("access-control-allow-origin", "*");
  response.setHeader("access-control-allow-methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
  response.setHeader(
    "access-control-allow-headers",
    "authorization,content-type,x-admin-token,x-user-id",
  );
}
