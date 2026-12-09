import type { INestApplication } from "@nestjs/common";
import type { ClientInfo } from "@pureportal/auth";
import { sendFetchResponse, toFetchRequest } from "@pureportal/api/node";
import type { NextFunction, Request, Response } from "express";
import { publicBaseUrl } from "../common/public-url.js";
import { IdentityService } from "../identity/identity.service.js";
import { PurePortalService } from "./pureportal.service.js";

const KIT_PATHS = new Set([
  "/api/v1",
  "/api/docs",
  "/mcp",
  "/oauth/authorize",
  "/oauth/token",
  "/oauth/register",
  "/oauth/revoke",
  "/.well-known/oauth-authorization-server",
]);

function handledPath(path: string): boolean {
  return (
    KIT_PATHS.has(path) ||
    path.startsWith("/api/v1/") ||
    path.startsWith("/.well-known/oauth-protected-resource")
  );
}

function isAuthPath(path: string): boolean {
  return path === "/auth" || path.startsWith("/auth/");
}

function clientOf(request: Request, trustProxy: boolean): ClientInfo {
  const country = trustProxy ? request.get("cf-ipcountry") : undefined;
  return { ip: request.ip ?? null, country: country ?? null };
}

export function mountPurePortal(app: INestApplication): void {
  const service = app.get(PurePortalService);
  const identity = app.get(IdentityService);
  const origin = publicBaseUrl();
  const trustProxy = Boolean(process.env.MIMORII_TRUST_PROXY?.trim());
  app.use((request: Request, response: Response, next: NextFunction) => {
    const client = clientOf(request, trustProxy);
    if (isAuthPath(request.path)) {
      const host = request.get("host");
      if (!host) {
        response.status(400).end();
        return;
      }
      identity.auth
        .handle(toFetchRequest(request, `${request.protocol}://${host}`), client)
        .then((answer) => (answer ? sendFetchResponse(answer, response) : next()))
        .catch(next);
      return;
    }
    if (!handledPath(request.path)) {
      next();
      return;
    }
    service
      .fetch(toFetchRequest(request, origin), client)
      .then((answer) => (answer ? sendFetchResponse(answer, response) : next()))
      .catch(next);
  });
}
