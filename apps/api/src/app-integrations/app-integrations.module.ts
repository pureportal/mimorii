import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ChecksModule } from "../checks/checks.module.js";
import { HeartbeatsModule } from "../heartbeats/heartbeats.module.js";
import { LogsModule } from "../logs/logs.module.js";
import { ResourcesModule } from "../resources/resources.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { AppIntegrationsService } from "./app-integrations.service.js";
import { AppsRouter } from "./apps.router.js";

@Module({
  imports: [AuthModule, TeamsModule, ResourcesModule, ChecksModule, HeartbeatsModule, LogsModule],
  providers: [AppIntegrationsService, AppsRouter],
  exports: [AppsRouter],
})
export class AppIntegrationsModule {}
