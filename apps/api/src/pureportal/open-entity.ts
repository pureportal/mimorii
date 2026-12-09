import { appRoutes } from "@mimorii/contracts";
import type { Express, Request, Response } from "express";
import type { OwnedEntity } from "../teams/team-access.service.js";

const entityRoutes: Record<OwnedEntity | "team", (id: string) => string> = {
  agent: () => appRoutes.agents,
  check: (id) => appRoutes.check(id),
  dashboard: (id) => appRoutes.dashboardEdit(id),
  heartbeat: () => appRoutes.heartbeats,
  incident: () => appRoutes.incidents,
  log_alert: (id) => appRoutes.logAlert(id),
  log_source: () => appRoutes.logSources,
  maintenance_window: () => appRoutes.maintenance,
  notification_channel: () => appRoutes.alertChannels,
  notification_delivery: () => appRoutes.alertHistory,
  notification_policy: () => appRoutes.alertRules,
  objective: () => appRoutes.serviceGoals,
  resource: (id) => appRoutes.resource(id),
  resource_alert: () => appRoutes.resources,
  saved_log_search: () => appRoutes.logs,
  status_page: () => appRoutes.statusPages,
  team: () => appRoutes.team,
  traffic_site: (id) => appRoutes.trafficSite(id),
};

function isEntityType(value: string): value is keyof typeof entityRoutes {
  return Object.hasOwn(entityRoutes, value);
}

export function serveOpenEntityLinks(application: Express): void {
  application.get(
    "/open/:type/:id",
    (request: Request<{ type: string; id: string }>, response: Response) => {
      const { type, id } = request.params;
      if (!isEntityType(type)) {
        response.status(404).end();
        return;
      }
      response.redirect(302, entityRoutes[type](id));
    }
  );
}
