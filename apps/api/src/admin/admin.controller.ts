import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import type { AuthenticatedUser } from "../common/rows.js";
import { PlatformSettingsService } from "../platform-settings/platform-settings.service.js";
import {
  UpdateGlobalUserAccessDto,
  UpdatePlatformSettingsDto,
  UpdateTeamLogsDto,
} from "./admin.dto.js";
import { AdminPasswordResetDto } from "../auth/auth.dto.js";
import { PasswordResetService } from "../auth/password-reset.service.js";
import { AdminTeamsService } from "./admin-teams.service.js";
import { AdminUsersService } from "./admin-users.service.js";
import { AdminService } from "./admin.service.js";
import { GlobalAdminGuard } from "./global-admin.guard.js";

@ApiTags("Global administration")
@ApiBearerAuth()
@UseGuards(AuthGuard, GlobalAdminGuard)
@Controller("admin")
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly users: AdminUsersService,
    private readonly teams: AdminTeamsService,
    private readonly passwordResets: PasswordResetService,
    private readonly settings: PlatformSettingsService
  ) {}

  @Get("statistics")
  statistics() {
    return this.admin.statistics();
  }

  @Get("users")
  userList(
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string
  ) {
    return this.users.list({ search, status, limit, offset });
  }

  @Patch("users/:id/access")
  updateUserAccess(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id") id: string,
    @Body() input: UpdateGlobalUserAccessDto
  ) {
    return this.users.updateAccess(actor, id, input);
  }

  @Post("users/:id/revoke-sessions")
  @HttpCode(204)
  revokeUserSessions(@CurrentUser() actor: AuthenticatedUser, @Param("id") id: string) {
    return this.users.revokeSessions(actor.id, id);
  }

  @Post("users/:id/password-reset")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  issuePasswordReset(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id") id: string,
    @Body() input: AdminPasswordResetDto
  ) {
    return this.passwordResets.issueByAdministrator(actor.id, id, input.sendEmail);
  }

  @Delete("users/:id/two-factor")
  @HttpCode(204)
  resetUserTwoFactor(@CurrentUser() actor: AuthenticatedUser, @Param("id") id: string) {
    return this.users.resetTwoFactor(actor.id, id);
  }

  @Get("teams")
  teamList(
    @Query("search") search?: string,
    @Query("logs") logs?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string
  ) {
    return this.teams.list({ search, logs, limit, offset });
  }

  @Patch("teams/:id/logs")
  updateTeamLogs(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id") id: string,
    @Body() input: UpdateTeamLogsDto
  ) {
    return this.teams.setLogs(actor.id, id, input.enabled);
  }

  @Get("settings")
  platformSettings() {
    return this.settings.get();
  }

  @Patch("settings")
  updatePlatformSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() input: UpdatePlatformSettingsDto
  ) {
    return this.settings.update(actor.id, input);
  }

  @Get("audit")
  audit(
    @Query("limit") limit?: string,
    @Query("before") before?: string,
    @Query("action") action?: string
  ) {
    return this.admin.audit({ limit, before, action });
  }
}
