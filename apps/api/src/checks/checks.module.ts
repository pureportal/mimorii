import { WebhooksModule } from "../webhooks/webhooks.module.js";
import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { IncidentsModule } from "../incidents/incidents.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { TechnologiesModule } from "../technologies/technologies.module.js";
import { CheckConfigService } from "./check-config.service.js";
import { CheckOrchestratorService } from "./check-orchestrator.service.js";
import { CheckRunnerService } from "./check-runner.service.js";
import { DatabaseCheckService } from "./database-check.service.js";
import { IcmpService } from "./icmp.service.js";
import { DomainCheckService } from "./protocols/domain-check.service.js";
import { GrpcCheckService } from "./protocols/grpc-check.service.js";
import { NtpCheckService } from "./protocols/ntp-check.service.js";
import { SmtpCheckService } from "./protocols/smtp-check.service.js";
import { TlsCheckService } from "./protocols/tls-check.service.js";
import { ChecksRouter } from "./checks.router.js";
import { ChecksService } from "./checks.service.js";
import { ResultsService } from "./results.service.js";

@Module({
  imports: [
    AuthModule,
    TeamsModule,
    IncidentsModule,
    MaintenanceModule,
    NotificationsModule,
    TechnologiesModule,
    WebhooksModule,
  ],
  providers: [
    CheckConfigService,
    CheckOrchestratorService,
    CheckRunnerService,
    DatabaseCheckService,
    IcmpService,
    TlsCheckService,
    SmtpCheckService,
    GrpcCheckService,
    NtpCheckService,
    DomainCheckService,
    ChecksService,
    ChecksRouter,
    ResultsService,
  ],
  exports: [
    CheckConfigService,
    CheckOrchestratorService,
    ChecksService,
    ChecksRouter,
    ResultsService,
  ],
})
export class ChecksModule {}
