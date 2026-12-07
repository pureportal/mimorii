import type { INestApplication } from "@nestjs/common";
import { sendFetchResponse, toFetchRequest } from "@pureportal/api/node";
import type { NextFunction, Request, Response } from "express";
import { publicBaseUrl } from "../common/public-url.js";
import { PurePortalService } from "./pureportal.service.js";

function handledPath(path: string): boolean {
  return path === "/api/v1" || path.startsWith("/api/v1/") || path === "/api/docs";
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
