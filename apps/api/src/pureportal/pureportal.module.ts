import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module.js";
import { AppIntegrationsModule } from "../app-integrations/app-integrations.module.js";
import { AccountModule } from "../account/account.module.js";
import { IdentityModule } from "../identity/identity.module.js";
import { AgentsModule } from "../agents/agents.module.js";
import { ChecksModule } from "../checks/checks.module.js";
import { DashboardsModule } from "../dashboards/dashboards.module.js";
import { HeartbeatsModule } from "../heartbeats/heartbeats.module.js";
import { IncidentsModule } from "../incidents/incidents.module.js";
import { LogsModule } from "../logs/logs.module.js";
import { MailModule } from "../mail/mail.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { ObjectivesModule } from "../objectives/objectives.module.js";
import { ResourceAlertsModule } from "../resource-alerts/resource-alerts.module.js";
import { ReportsModule } from "../reports/reports.module.js";
import { ResourcesModule } from "../resources/resources.module.js";
import { StatusPagesModule } from "../status-pages/status-pages.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { TrafficModule } from "../traffic/traffic.module.js";
import { ConnectedAppAlertsService } from "./connected-app-alerts.service.js";
import { KitModule } from "./kit.module.js";
import { PurePortalService } from "./pureportal.service.js";

@Module({
  imports: [
    AdminModule,
    AppIntegrationsModule,
    AccountModule,
    IdentityModule,
    AgentsModule,
    ChecksModule,
    DashboardsModule,
    HeartbeatsModule,
    IncidentsModule,
    KitModule,
    LogsModule,
    MailModule,
    MaintenanceModule,
    NotificationsModule,
    ObjectivesModule,
    ResourceAlertsModule,
    ReportsModule,
    ResourcesModule,
    StatusPagesModule,
    TeamsModule,
    TrafficModule,
  ],
  providers: [ConnectedAppAlertsService, PurePortalService],
  exports: [PurePortalService],
})
export class PurePortalModule {}
