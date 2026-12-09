import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { LogsModule } from "../logs/logs.module.js";
import { PlatformSettingsModule } from "../platform-settings/platform-settings.module.js";
import { KitModule } from "../pureportal/kit.module.js";
import { AdminRouter } from "./admin.router.js";
import { AdminTeamsService } from "./admin-teams.service.js";
import { AdminUsersService } from "./admin-users.service.js";
import { AdminService } from "./admin.service.js";

@Module({
  imports: [AuditModule, AuthModule, KitModule, LogsModule, PlatformSettingsModule],
  providers: [AdminService, AdminUsersService, AdminTeamsService, AdminRouter],
  exports: [AdminRouter],
})
export class AdminModule {}
