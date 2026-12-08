import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ChecksModule } from "../checks/checks.module.js";
import { IncidentsModule } from "../incidents/incidents.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { ObjectivesModule } from "../objectives/objectives.module.js";
import { PurePortalService } from "./pureportal.service.js";

@Module({
  imports: [AuthModule, ChecksModule, IncidentsModule, MaintenanceModule, ObjectivesModule],
  providers: [PurePortalService],
  exports: [PurePortalService],
})
export class PurePortalModule {}
