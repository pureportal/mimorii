import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IncidentsModule } from "../incidents/incidents.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { PurePortalService } from "./pureportal.service.js";

@Module({
  imports: [AuthModule, IncidentsModule, MaintenanceModule],
  providers: [PurePortalService],
  exports: [PurePortalService],
})
export class PurePortalModule {}
