import { Module } from "@nestjs/common";
import { TeamsModule } from "../teams/teams.module.js";
import { TrafficCollectorService } from "./traffic-collector.service.js";
import { TrafficCountsService } from "./traffic-counts.service.js";
import { TrafficPublicController } from "./traffic-public.controller.js";
import { TrafficReportsService } from "./traffic-reports.service.js";
import { TrafficRouter } from "./traffic.router.js";
import { TrafficSitesService } from "./traffic-sites.service.js";

@Module({
  imports: [TeamsModule],
  controllers: [TrafficPublicController],
  providers: [
    TrafficSitesService,
    TrafficCollectorService,
    TrafficCountsService,
    TrafficReportsService,
    TrafficRouter,
  ],
  exports: [TrafficSitesService, TrafficReportsService, TrafficRouter],
})
export class TrafficModule {}
