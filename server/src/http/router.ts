import type { IncomingMessage, ServerResponse } from "node:http";
import { URL } from "node:url";

export type RequestContext = {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  method: string;
  params: Record<string, string>;
  query: Record<string, string>;
};

export type RouteHandler = (context: RequestContext) => Promise<void> | void;

type RouteEntry = {
  method: string;
  // /admin/campaigns/:id/content-versions/:versionId  -> regex + names
  regex: RegExp;
  paramNames: string[];
  handler: RouteHandler;
};

/**
 * Tiny pattern router — keeps the existing "node:http" footprint while letting
 * us split routes into per-domain files. Patterns support `/foo/:id` style
 * params; everything else is a literal match.
 */
export class Router {
  private readonly routes: RouteEntry[] = [];

  register(method: string, pattern: string, handler: RouteHandler): void {
    const paramNames: string[] = [];
    const regexPattern = pattern
      .replace(/\/:([a-zA-Z0-9_]+)/g, (_, name: string) => {
        paramNames.push(name);
        return "/([^/]+)";
      });
    const regex = new RegExp(`^${regexPattern}$`);
    this.routes.push({ method, regex, paramNames, handler });
  }

  get(pattern: string, handler: RouteHandler) { this.register("GET", pattern, handler); }
  post(pattern: string, handler: RouteHandler) { this.register("POST", pattern, handler); }
  put(pattern: string, handler: RouteHandler) { this.register("PUT", pattern, handler); }
  patch(pattern: string, handler: RouteHandler) { this.register("PATCH", pattern, handler); }
  delete(pattern: string, handler: RouteHandler) { this.register("DELETE", pattern, handler); }

  match(method: string, pathname: string): { handler: RouteHandler; params: Record<string, string> } | null {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const match = route.regex.exec(pathname);
      if (!match) continue;
      const params: Record<string, string> = {};
      route.paramNames.forEach((name, idx) => {
        params[name] = decodeURIComponent(match[idx + 1] ?? "");
      });
      return { handler: route.handler, params };
    }
    return null;
  }
}

export async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

export function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

export function sendHtml(response: ServerResponse, statusCode: number, body: string): void {
  response.writeHead(statusCode, { "content-type": "text/html; charset=utf-8" });
  response.end(body);
}

export function sendBuffer(
  response: ServerResponse,
  statusCode: number,
  contentType: string,
  body: Buffer,
): void {
  response.writeHead(statusCode, {
    "content-type": contentType,
    "cache-control": "no-store",
  });
  response.end(body);
}

export function queryFromUrl(url: URL): Record<string, string> {
  const result: Record<string, string> = {};
  url.searchParams.forEach((value, key) => { result[key] = value; });
  return result;
}
