import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import {
  actorOf,
  decodeCursor,
  encodeCursor,
  guard,
  pageOf,
  type ApiContext,
} from "@pureportal/api";
import * as z from "zod";
import { AuditEventsService } from "../audit/audit-events.service.js";
import { adminContract } from "../contract/admin.js";
import { DatabaseService } from "../database/database.service.js";
import { IdentityService } from "../identity/identity.service.js";
import { SignInProviderService } from "../identity/sign-in-provider.service.js";
import { PlatformSettingsService } from "../platform-settings/platform-settings.service.js";
import { globalAdminOnly } from "../pureportal/global-admin.js";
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
    private readonly identity: IdentityService,
    private readonly signInProviders: SignInProviderService,
    private readonly settings: PlatformSettingsService,
    private readonly auditEvents: AuditEventsService,
    private readonly database: DatabaseService
  ) {}

  create() {
    const api = implement(adminContract)
      .$context<ApiContext>()
      .use(guard)
      .use(httpErrors)
      .use(globalAdminOnly(this.database));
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
        updateSettings: api.updateSettings.handler(async ({ input, context }) => {
          const settings = await this.settings.update(actorOf(context).userId, input);
          this.identity.setRegistration(settings.registrationEnabled);
          return settings;
        }),
        signInProvider: api.signInProvider.handler(async () => ({
          provider: await this.signInProviders.get(),
        })),
        saveSignInProvider: api.saveSignInProvider.handler(async ({ input, context }) => ({
          provider: await this.signInProviders.save(actorOf(context).userId, input),
        })),
        removeSignInProvider: api.removeSignInProvider.handler(({ context }) =>
          this.signInProviders.remove(actorOf(context).userId)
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
