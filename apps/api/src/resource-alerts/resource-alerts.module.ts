import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { ResourceAlertsRouter } from "./resource-alerts.router.js";
import { ResourceAlertsService } from "./resource-alerts.service.js";

@Module({
  imports: [NotificationsModule, TeamsModule],
  providers: [ResourceAlertsRouter, ResourceAlertsService],
  exports: [ResourceAlertsRouter, ResourceAlertsService],
})
export class ResourceAlertsModule {}
