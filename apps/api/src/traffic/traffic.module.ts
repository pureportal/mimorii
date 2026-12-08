import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { TrafficCollectorService } from "./traffic-collector.service.js";
import { TrafficPublicController } from "./traffic-public.controller.js";
import { TrafficReportsService } from "./traffic-reports.service.js";
import { TrafficRouter } from "./traffic.router.js";
import { TrafficSitesService } from "./traffic-sites.service.js";

@Module({
  imports: [AuthModule, TeamsModule],
  controllers: [TrafficPublicController],
  providers: [TrafficSitesService, TrafficCollectorService, TrafficReportsService, TrafficRouter],
  exports: [TrafficSitesService, TrafficReportsService, TrafficRouter],
})
export class TrafficModule {}
