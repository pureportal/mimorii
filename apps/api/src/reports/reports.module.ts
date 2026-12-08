import { Module } from "@nestjs/common";
import { AnalyticsModule } from "../analytics/analytics.module.js";
import { AuditModule } from "../audit/audit.module.js";
import { ExportsModule } from "../exports/exports.module.js";
import { ReportsRouter } from "./reports.router.js";

@Module({
  imports: [AnalyticsModule, AuditModule, ExportsModule],
  providers: [ReportsRouter],
  exports: [ReportsRouter],
})
export class ReportsModule {}
