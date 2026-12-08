import { Injectable, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { createApiHandler, type ApiHandler } from "@pureportal/api";
import { createPgIdempotencyStore, idempotencyMigrations } from "@pureportal/api/pg";
import { createAuthorizationServer } from "@pureportal/oauth";
import { createPgOAuthStore, runMigrations } from "@pureportal/oauth/pg";
import pg from "pg";
import { jwtSecret } from "../auth/jwt-secret.js";
import { SessionService } from "../auth/session.service.js";
import { publicBaseUrl } from "../common/public-url.js";
import { mimoriiDocument, TITLE } from "../contract/index.js";
import { SLUG } from "../contract/shared.js";
import { databaseConnection } from "../mikro-orm.config.js";
import { AccountRouter } from "../auth/account.router.js";
import { AdminRouter } from "../admin/admin.router.js";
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

const BEARER = /^Bearer\s+(\S+)$/i;

@Injectable()
export class PurePortalService implements OnModuleInit, OnApplicationShutdown {
  private readonly pool = new pg.Pool({
    host: databaseConnection.host,
    port: databaseConnection.port,
    database: databaseConnection.dbName,
    user: databaseConnection.user,
    password: databaseConnection.password,
    max: 5,
  });
  private api: ApiHandler | null = null;

  constructor(
    private readonly sessions: SessionService,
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
    private readonly admin: AdminRouter
  ) {}

  async onModuleInit(): Promise<void> {
    await runMigrations(this.pool, idempotencyMigrations);
    const origin = publicBaseUrl();
    const authorizationServer = createAuthorizationServer({
      issuer: origin,
      resourceName: TITLE,
      tokenPrefix: SLUG,
      secret: jwtSecret(),
      store: createPgOAuthStore(this.pool),
    });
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
      },
      origin,
      title: TITLE,
      document: await mimoriiDocument(),
      authorizationServer,
      sessionUser: async (request) => {
        const token = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
        if (!token || token.startsWith("mim_")) return null;
        const session = await this.sessions.authenticate(token);
        return session ? { userId: session.user.id, tenantId: null } : null;
      },
      idempotency: createPgIdempotencyStore(this.pool),
    });
  }

  async fetch(request: Request, clientAddress: string): Promise<Response | null> {
    if (!this.api) throw new Error("The API handler is not ready");
    return this.api.fetch(request, { clientAddress });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
