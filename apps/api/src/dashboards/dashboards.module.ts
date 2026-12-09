import { Module } from "@nestjs/common";
import { TeamsModule } from "../teams/teams.module.js";
import { DashboardDataService } from "./dashboard-data.service.js";
import { DashboardsRouter } from "./dashboards.router.js";
import { DashboardsService } from "./dashboards.service.js";

@Module({
  imports: [TeamsModule],
  providers: [DashboardsService, DashboardDataService, DashboardsRouter],
  exports: [DashboardsRouter],
})
export class DashboardsModule {}
