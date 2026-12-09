import { Inject, Injectable, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { createApiHandler, type ApiHandler } from "@pureportal/api";
import { createPgIdempotencyStore } from "@pureportal/api/pg";
import {
  createAuditRecorder,
  createConnectionsRouter,
  createMcpEndpoint,
  type McpEndpoint,
} from "@pureportal/server";
import { createPgHandleStore } from "@pureportal/server/pg";
import { createWebhookRouter } from "@pureportal/webhooks";
import type { ClientInfo } from "@pureportal/auth";
import { publicBaseUrl } from "../common/public-url.js";
import { serverSecret } from "../common/server-secret.js";
import { mimoriiDocument, TITLE } from "../contract/index.js";
import { DatabaseService } from "../database/database.service.js";
import { SLUG } from "../contract/shared.js";
import { IdentityService } from "../identity/identity.service.js";
import { ANDROID_CLIENT_ID } from "../identity/native-client.js";
import { applicationVersion } from "../version.js";
import { AccountRouter } from "../account/account.router.js";
import { AdminRouter } from "../admin/admin.router.js";
import { BillingRouter } from "../billing/billing.router.js";
import { AgentsRouter } from "../agents/agents.router.js";
import { AppsRouter } from "../app-integrations/apps.router.js";
import { ChecksRouter } from "../checks/checks.router.js";
import { DashboardsRouter } from "../dashboards/dashboards.router.js";
import { HeartbeatsRouter } from "../heartbeats/heartbeats.router.js";
import { IncidentsRouter } from "../incidents/incidents.router.js";
import { LogQueriesRouter } from "../logs/log-queries.router.js";
import { LogsRouter } from "../logs/logs.router.js";
import { MaintenanceRouter } from "../maintenance/maintenance.router.js";
import { NotificationsRouter } from "../notifications/notifications.router.js";
import { PushEndpointsRouter } from "../notifications/push-endpoints.router.js";
import { ObjectivesRouter } from "../objectives/objectives.router.js";
import { ResourceAlertsRouter } from "../resource-alerts/resource-alerts.router.js";
import { ReportsRouter } from "../reports/reports.router.js";
import { ResourcesRouter } from "../resources/resources.router.js";
import { StatusPagesRouter } from "../status-pages/status-pages.router.js";
import { TeamsRouter } from "../teams/teams.router.js";
import { TrafficRouter } from "../traffic/traffic.router.js";
import { mimoriiEvents } from "../webhooks/events.js";
import { KitService } from "./kit.service.js";
import { mimoriiPrompts } from "./prompts.js";
import { showIncident, showLogs, showStatusOverview } from "./view-tools.js";
import { mimoriiViews } from "./views.js";

const BEARER = /^Bearer\s+(\S+)$/i;
const STEP_UP_ROUTES = new Set([
  "POST /api/v1/access-tokens",
  "PUT /api/v1/sign-in-settings",
  "DELETE /api/v1/sign-in-settings",
]);

const INSTRUCTIONS =
  "Mimorii monitors websites, servers and apps for a team: checks, heartbeats, incidents, maintenance windows, service objectives, logs and status pages. Most operations take a teamId; find it with list_teams. Start with get_team_overview or show_status_overview for the current state of a team.";

const RESOURCES = [
  {
    type: "incident",
    title: "Incident",
    description: "An incident with its updates and notes",
    operation: "get_incident",
  },
  {
    type: "resource",
    title: "Resource",
    description: "A monitored website, server or app",
    operation: "get_resource",
  },
  {
    type: "check",
    title: "Check",
    description: "An uptime check with its latest result",
    operation: "get_check",
  },
  {
    type: "heartbeat",
    title: "Heartbeat",
    description: "A heartbeat monitor with its last ping",
    operation: "get_heartbeat",
  },
  {
    type: "maintenance_window",
    title: "Maintenance window",
    description: "A planned maintenance window",
    operation: "get_maintenance_window",
  },
  {
    type: "dashboard",
    title: "Dashboard",
    description: "A dashboard with its widgets",
    operation: "get_dashboard",
  },
  {
    type: "agent",
    title: "Agent",
    description: "A server agent and its last report",
    operation: "get_agent",
  },
];

function allowedHostnames(): string[] {
  return (process.env.MIMORII_MCP_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
}

@Injectable()
export class PurePortalService implements OnModuleInit, OnApplicationShutdown {
  private api: ApiHandler | null = null;
  private mcp: McpEndpoint | null = null;
  private readonly clients = new WeakMap<Request, ClientInfo>();
  private readonly nativeUsers = new WeakMap<Request, string>();

  constructor(
    private readonly kit: KitService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    private readonly identity: IdentityService,
    private readonly incidents: IncidentsRouter,
    private readonly maintenance: MaintenanceRouter,
    private readonly objectives: ObjectivesRouter,
    private readonly checks: ChecksRouter,
    private readonly heartbeats: HeartbeatsRouter,
    private readonly resourceAlerts: ResourceAlertsRouter,
    private readonly resources: ResourcesRouter,
    private readonly agents: AgentsRouter,
    private readonly teams: TeamsRouter,
    private readonly reports: ReportsRouter,
    private readonly logs: LogsRouter,
    private readonly logQueries: LogQueriesRouter,
    private readonly notifications: NotificationsRouter,
    private readonly pushEndpoints: PushEndpointsRouter,
    private readonly statusPages: StatusPagesRouter,
    private readonly dashboards: DashboardsRouter,
    private readonly traffic: TrafficRouter,
    private readonly apps: AppsRouter,
    private readonly account: AccountRouter,
    private readonly admin: AdminRouter,
    private readonly billing: BillingRouter
  ) {}

  async onModuleInit(): Promise<void> {
    const origin = publicBaseUrl();
    const { authorizationServer, auditStore, pool } = this.kit;
    const document = await mimoriiDocument();
    this.api = createApiHandler({
      router: {
        checks: this.checks.create(),
        heartbeats: this.heartbeats.create(),
        incidents: this.incidents.create(),
        maintenance: this.maintenance.create(),
        objectives: this.objectives.create(),
        resourceAlerts: this.resourceAlerts.create(),
        resources: this.resources.create(),
        agents: this.agents.create(),
        teams: this.teams.create(),
        reports: this.reports.create(),
        logs: this.logs.create(),
        logQueries: this.logQueries.create(),
        notifications: this.notifications.create(),
        pushEndpoints: this.pushEndpoints.create(),
        statusPages: this.statusPages.create(),
        dashboards: this.dashboards.create(),
        traffic: this.traffic.create(),
        apps: this.apps.create(),
        account: this.account.create(),
        admin: this.admin.create(),
        billing: this.billing.create(),
        ...createConnectionsRouter({ authorizationServer, auditStore }),
        ...createWebhookRouter({ store: this.kit.webhookStore, events: mimoriiEvents }),
      },
      origin,
      title: TITLE,
      document,
      authorizationServer,
      sessionUser: async (request) => {
        const nativeUser = this.nativeUsers.get(request);
        if (nativeUser) return { userId: nativeUser, tenantId: null };
        const signedIn = await this.identity.auth.signedIn(
          request,
          this.clients.get(request) ?? { ip: null }
        );
        return signedIn?.user.status === "active"
          ? { userId: signedIn.user.id, tenantId: null }
          : null;
      },
      idempotency: createPgIdempotencyStore(pool),
    });
    this.mcp = createMcpEndpoint({
      slug: SLUG,
      title: TITLE,
      version: applicationVersion,
      origin,
      instructions: INSTRUCTIONS,
      document,
      api: this.api,
      authorizationServer,
      stateSecret: serverSecret(),
      handles: createPgHandleStore(pool),
      audit: createAuditRecorder(auditStore, async () => {}),
      tools: [showStatusOverview, showIncident, showLogs],
      views: mimoriiViews,
      resources: RESOURCES,
      prompts: mimoriiPrompts(this.database),
      allowedHostnames: allowedHostnames(),
    });
  }

  async fetch(request: Request, client: ClientInfo): Promise<Response | null> {
    if (!this.api || !this.mcp) throw new Error("The API handler is not ready");
    const clientAddress = client.ip ?? "unknown";
    const stepUp = await this.stepUpResponse(request, client);
    if (stepUp) return stepUp;
    const apiRequest = await this.withNativeSession(request);
    this.clients.set(apiRequest, client);
    return (
      (await this.mcp.fetch(apiRequest)) ??
      (await this.kit.authorizationServer.handle(apiRequest, { clientAddress })) ??
      (await this.api.fetch(apiRequest, { clientAddress }))
    );
  }

  private async stepUpResponse(request: Request, client: ClientInfo): Promise<Response | null> {
    if (!STEP_UP_ROUTES.has(`${request.method} ${new URL(request.url).pathname}`)) return null;
    const signedIn = await this.identity.auth.signedIn(request, client);
    if (!signedIn || signedIn.stepUpFresh) return null;
    return this.identity.auth.stepUpRequired(signedIn.user);
  }

  private async withNativeSession(request: Request): Promise<Request> {
    if (!new URL(request.url).pathname.startsWith("/api/v1/")) return request;
    const token = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) return request;
    const principal = await this.kit.authorizationServer.verifyToken(token);
    if (
      principal?.clientId !== ANDROID_CLIENT_ID ||
      !principal.scopes.includes("mcp:read") ||
      !principal.scopes.includes("mcp:write")
    ) {
      return request;
    }
    const headers = new Headers(request.headers);
    headers.delete("authorization");
    headers.set("origin", publicBaseUrl());
    const init: RequestInit & { duplex: "half" } = { headers, duplex: "half" };
    const nativeRequest = new Request(request, init);
    this.nativeUsers.set(nativeRequest, principal.userId);
    return nativeRequest;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.mcp?.close();
  }
}
