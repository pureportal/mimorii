import { WebhooksModule } from "../webhooks/webhooks.module.js";
import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { IncidentsRouter } from "./incidents.router.js";
import { IncidentsService } from "./incidents.service.js";

@Module({
  imports: [AuthModule, TeamsModule, MaintenanceModule, NotificationsModule, WebhooksModule],
  providers: [IncidentsService, IncidentsRouter],
  exports: [IncidentsService, IncidentsRouter],
})
export class IncidentsModule {}
