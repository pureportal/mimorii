import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { APP_GUARD } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AgentsModule } from "./agents/agents.module.js";
import { AdminModule } from "./admin/admin.module.js";
import { AppIntegrationsModule } from "./app-integrations/app-integrations.module.js";
import { AccountModule } from "./account/account.module.js";
import { IdentityModule } from "./identity/identity.module.js";
import { BillingModule } from "./billing/billing.module.js";
import { ChecksModule } from "./checks/checks.module.js";
import { CommonModule } from "./common/common.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { DashboardsModule } from "./dashboards/dashboards.module.js";
import databaseConfig from "./mikro-orm.config.js";
import { HealthModule } from "./health/health.module.js";
import { HeartbeatsModule } from "./heartbeats/heartbeats.module.js";
import { IncidentsModule } from "./incidents/incidents.module.js";
import { LogsModule } from "./logs/logs.module.js";
import { MaintenanceModule } from "./maintenance/maintenance.module.js";
import { NotificationsModule } from "./notifications/notifications.module.js";
import { ObjectivesModule } from "./objectives/objectives.module.js";
import { PurePortalModule } from "./pureportal/pureportal.module.js";
import { PlatformSettingsModule } from "./platform-settings/platform-settings.module.js";
import { ResourcesModule } from "./resources/resources.module.js";
import { ResourceAlertsModule } from "./resource-alerts/resource-alerts.module.js";
import { RetentionModule } from "./retention/retention.module.js";
import { StatusPagesModule } from "./status-pages/status-pages.module.js";
import { TechnologiesModule } from "./technologies/technologies.module.js";
import { TeamsModule } from "./teams/teams.module.js";
import { TrafficModule } from "./traffic/traffic.module.js";

@Module({
  imports: [
    MikroOrmModule.forRoot({
      ...databaseConfig,
      migrations: { ...databaseConfig.migrations, snapshot: false },
    }),
    DatabaseModule,
    CommonModule,
    PlatformSettingsModule,
    BillingModule,
    ThrottlerModule.forRoot({
      skipIf: () => process.env.NODE_ENV === "test",
      throttlers: [
        {
          ttl: 60_000,
          limit: Math.min(Math.max(Number(process.env.MIMORII_RATE_LIMIT) || 180, 10), 100_000),
        },
      ],
    }),
    ScheduleModule.forRoot(),
    IdentityModule,
    AccountModule,
    AdminModule,
    TeamsModule,
    DashboardsModule,
    ResourcesModule,
    AppIntegrationsModule,
    ResourceAlertsModule,
    RetentionModule,
    ChecksModule,
    HeartbeatsModule,
    AgentsModule,
    IncidentsModule,
    LogsModule,
    MaintenanceModule,
    NotificationsModule,
    ObjectivesModule,
    StatusPagesModule,
    TechnologiesModule,
    TrafficModule,
    HealthModule,
    PurePortalModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
