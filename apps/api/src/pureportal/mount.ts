import type { INestApplication } from "@nestjs/common";
import { sendFetchResponse, toFetchRequest } from "@pureportal/api/node";
import type { NextFunction, Request, Response } from "express";
import { publicBaseUrl } from "../common/public-url.js";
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

export function mountPurePortal(app: INestApplication): void {
  const service = app.get(PurePortalService);
  const origin = publicBaseUrl();
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (!handledPath(request.path)) {
      next();
      return;
    }
    service
      .fetch(toFetchRequest(request, origin), request.ip ?? "unknown")
      .then((answer) => (answer ? sendFetchResponse(answer, response) : next()))
      .catch(next);
  });
}
