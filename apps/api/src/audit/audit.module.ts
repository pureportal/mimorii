import { Module } from "@nestjs/common";
import { TeamsModule } from "../teams/teams.module.js";
import { AuditEventsService } from "./audit-events.service.js";

@Module({
  imports: [TeamsModule],
  providers: [AuditEventsService],
  exports: [AuditEventsService],
})
export class AuditModule {}
