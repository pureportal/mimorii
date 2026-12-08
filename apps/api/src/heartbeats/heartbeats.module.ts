import { Module } from "@nestjs/common";
import { IncidentsModule } from "../incidents/incidents.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { HeartbeatIngestionController } from "./heartbeats.controller.js";
import { HeartbeatsRouter } from "./heartbeats.router.js";
import { HeartbeatsService } from "./heartbeats.service.js";

@Module({
  imports: [TeamsModule, IncidentsModule],
  controllers: [HeartbeatIngestionController],
  providers: [HeartbeatsService, HeartbeatsRouter],
  exports: [HeartbeatsService, HeartbeatsRouter],
})
export class HeartbeatsModule {}
