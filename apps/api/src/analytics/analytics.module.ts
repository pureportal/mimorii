import { Module } from "@nestjs/common";
import { TeamsModule } from "../teams/teams.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { AnalyticsService } from "./analytics.service.js";

@Module({
  imports: [TeamsModule, MaintenanceModule],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
