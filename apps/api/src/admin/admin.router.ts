import { Injectable } from "@nestjs/common";
import { implement, os } from "@orpc/server";
import {
  actorOf,
  ApiError,
  decodeCursor,
  encodeCursor,
  guard,
  pageOf,
  type ApiContext,
} from "@pureportal/api";
import * as z from "zod";
import { AuditEventsService } from "../audit/audit-events.service.js";
import { PasswordResetService } from "../auth/password-reset.service.js";
import { adminContract } from "../contract/admin.js";
import { PlatformSettingsService } from "../platform-settings/platform-settings.service.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { AdminTeamsService } from "./admin-teams.service.js";
import { AdminUsersService } from "./admin-users.service.js";
import { AdminService } from "./admin.service.js";

const offsetCursor = z.object({ offset: z.number().int().min(0) });
const auditCursor = z.object({ createdAt: z.string(), id: z.string() });

function countedPageOf<TItem>(
  result: { items: TItem[]; total: number },
  limit: number,
  offset: number
) {
  const next = offset + limit;
  return {
    items: result.items,
    nextCursor: next < result.total ? encodeCursor({ offset: next }) : null,
    totalCount: result.total,
  };
}

@Injectable()
export class AdminRouter {
  constructor(
    private readonly admin: AdminService,
    private readonly users: AdminUsersService,
    private readonly teams: AdminTeamsService,
    private readonly passwordResets: PasswordResetService,
    private readonly settings: PlatformSettingsService,
    private readonly auditEvents: AuditEventsService
  ) {}

  create() {
    const globalAdmin = os.$context<ApiContext>().middleware(async ({ context, next }) => {
      if (!(await this.users.isGlobalAdmin(actorOf(context).userId))) {
        throw new ApiError("forbidden", "Global administrator access required");
      }
      return next();
    });
    const api = implement(adminContract)
      .$context<ApiContext>()
      .use(guard)
      .use(httpErrors)
      .use(globalAdmin);
    return implement(adminContract)
      .$context<ApiContext>()
      .router({
        statistics: api.statistics.handler(() => this.admin.statistics()),
        users: api.users.handler(async ({ input }) => {
          const offset = decodeCursor(input.cursor, offsetCursor)?.offset ?? 0;
          const result = await this.users.list({
            search: input.search || undefined,
            status: input.status,
            limit: input.limit,
            offset,
          });
          return countedPageOf(result, input.limit, offset);
        }),
        updateUser: api.updateUser.handler(({ input, context }) =>
          this.users.updateAccess(actorOf(context).userId, input.userId, input)
        ),
        revokeSessions: api.revokeSessions.handler(async ({ input, context }) => {
          await this.users.revokeSessions(actorOf(context).userId, input.userId);
          return { revoked: true as const };
        }),
        issuePasswordReset: api.issuePasswordReset.handler(({ input, context }) => {
          context.resHeaders?.set("cache-control", "no-store");
          return this.passwordResets.issueByAdministrator(
            actorOf(context).userId,
            input.userId,
            input.sendEmail
          );
        }),
        resetTwoFactor: api.resetTwoFactor.handler(({ input, context }) =>
          this.users.resetTwoFactor(actorOf(context).userId, input.userId)
        ),
        teams: api.teams.handler(async ({ input }) => {
          const offset = decodeCursor(input.cursor, offsetCursor)?.offset ?? 0;
          const result = await this.teams.list({
            search: input.search || undefined,
            logs: input.logs,
            limit: input.limit,
            offset,
          });
          return countedPageOf(result, input.limit, offset);
        }),
        updateTeam: api.updateTeam.handler(({ input, context }) =>
          this.teams.setLogs(actorOf(context).userId, input.teamId, input.logsEnabled)
        ),
        settings: api.settings.handler(() => this.settings.get()),
        updateSettings: api.updateSettings.handler(({ input, context }) =>
          this.settings.update(actorOf(context).userId, input)
        ),
        auditEvents: api.auditEvents.handler(async ({ input }) => {
          const events = await this.auditEvents.platform({
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, auditCursor),
            ...(input.action ? { action: input.action } : {}),
          });
          return pageOf(events, input.limit, (last) => ({
            createdAt: last.createdAt,
            id: last.id,
          }));
        }),
      });
  }
}
