import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IncidentsModule } from "../incidents/incidents.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { PublicStatusPagesController } from "./status-pages.controller.js";
import { StatusPagesRouter } from "./status-pages.router.js";
import { StatusPagesService } from "./status-pages.service.js";

@Module({
  imports: [AuthModule, TeamsModule, IncidentsModule, MaintenanceModule],
  controllers: [PublicStatusPagesController],
  providers: [StatusPagesService, StatusPagesRouter],
  exports: [StatusPagesRouter],
})
export class StatusPagesModule {}
