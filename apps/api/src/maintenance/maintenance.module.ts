import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { MaintenanceRouter } from "./maintenance.router.js";
import { MaintenanceService } from "./maintenance.service.js";

@Module({
  imports: [AuthModule, TeamsModule, NotificationsModule],
  providers: [MaintenanceService, MaintenanceRouter],
  exports: [MaintenanceService, MaintenanceRouter],
})
export class MaintenanceModule {}
