import { generateOpenApiDocument } from "@pureportal/api";
import { connectionsContract } from "@pureportal/server";
import { eventTypesOf, webhookContract, webhooksDocument } from "@pureportal/webhooks";
import { applicationVersion } from "../version.js";
import { accountContract } from "./account.js";
import { adminContract } from "./admin.js";
import { agentsContract } from "./agents.js";
import { appsContract } from "./apps.js";
import { billingContract } from "./billing.js";
import { checksContract } from "./checks.js";
import { dashboardsContract } from "./dashboards.js";
import { heartbeatsContract } from "./heartbeats.js";
import { incidentsContract } from "./incidents.js";
import { logQueriesContract } from "./log-queries.js";
import { logsContract } from "./logs.js";
import { maintenanceContract } from "./maintenance.js";
import { notificationsContract } from "./notifications.js";
import { objectivesContract } from "./objectives.js";
import { pushEndpointsContract } from "./push-endpoints.js";
import { reportsContract } from "./reports.js";
import { resourceAlertsContract } from "./resource-alerts.js";
import { resourcesContract } from "./resources.js";
import { statusPagesContract } from "./status-pages.js";
import { teamsContract } from "./teams.js";
import { trafficContract } from "./traffic.js";
import { mimoriiEvents } from "../webhooks/events.js";
import { SLUG } from "./shared.js";

export const TITLE = "Mimorii";

export const contract = {
  account: accountContract,
  admin: adminContract,
  agents: agentsContract,
  apps: appsContract,
  billing: billingContract,
  checks: checksContract,
  dashboards: dashboardsContract,
  heartbeats: heartbeatsContract,
  incidents: incidentsContract,
  logs: logsContract,
  logQueries: logQueriesContract,
  maintenance: maintenanceContract,
  notifications: notificationsContract,
  objectives: objectivesContract,
  pushEndpoints: pushEndpointsContract,
  reports: reportsContract,
  resourceAlerts: resourceAlertsContract,
  resources: resourcesContract,
  statusPages: statusPagesContract,
  teams: teamsContract,
  traffic: trafficContract,
  ...connectionsContract,
  ...webhookContract(eventTypesOf(mimoriiEvents)),
};

export function mimoriiDocument() {
  return generateOpenApiDocument(contract, {
    title: TITLE,
    version: applicationVersion,
    description: "Uptime monitoring, incidents, logs and status pages of Mimorii.",
    session: { cookie: `__Host-${SLUG}_session` },
    webhooks: webhooksDocument(mimoriiEvents),
  });
}
