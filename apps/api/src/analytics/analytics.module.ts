import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { AnalyticsService } from "./analytics.service.js";

@Module({
  imports: [AuthModule, TeamsModule, MaintenanceModule],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
