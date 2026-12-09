import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import {
  actorOf,
  decodeCursor,
  guard,
  pageOf,
  setLocation,
  type ApiContext,
} from "@pureportal/api";
import * as z from "zod";
import { logsContract } from "../contract/logs.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { LogAlertsService } from "./log-alerts.service.js";
import { LogSavedSearchesService } from "./log-saved-searches.service.js";
import { LogSettingsService } from "./log-settings.service.js";
import { LogSourcesService } from "./log-sources.service.js";

const titleCursor = z.object({ title: z.string(), id: z.string() });

@Injectable()
export class LogsRouter {
  constructor(
    private readonly settings: LogSettingsService,
    private readonly sources: LogSourcesService,
    private readonly alerts: LogAlertsService,
    private readonly savedSearches: LogSavedSearchesService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(logsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const sourceOwner = (context: ApiContext, logSourceId: string) =>
      this.access.teamOf("log_source", logSourceId, actorOf(context).userId);
    const alertOwner = (context: ApiContext, logAlertId: string) =>
      this.access.teamOf("log_alert", logAlertId, actorOf(context).userId);
    return implement(logsContract)
      .$context<ApiContext>()
      .router({
        settings: api.settings.handler(async ({ input, context }) =>
          this.settings.get(actorOf(context).userId, input.teamId)
        ),
        updateSettings: api.updateSettings.handler(async ({ input, context }) =>
          this.settings.updateRetention(actorOf(context).userId, input.teamId, input.retentionDays)
        ),
        sources: api.sources.handler(async ({ input, context }) => {
          const sources = await this.sources.list(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, titleCursor),
          });
          return pageOf(sources, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        createSource: api.createSource.handler(async ({ input, context }) => {
          const created = await this.sources.create(actorOf(context).userId, input.teamId, {
            title: input.title,
            ...(input.labels ? { labels: input.labels } : {}),
          });
          setLocation(context, `/api/v1/log-sources/${created.logSource.id}`);
          return created;
        }),
        updateSource: api.updateSource.handler(async ({ input, context }) =>
          this.sources.update(
            actorOf(context).userId,
            await sourceOwner(context, input.logSourceId),
            input.logSourceId,
            {
              ...(input.title !== undefined ? { title: input.title } : {}),
              ...(input.labels !== undefined ? { labels: input.labels } : {}),
            }
          )
        ),
        removeSource: api.removeSource.handler(async ({ input, context }) =>
          this.sources.remove(
            actorOf(context).userId,
            await sourceOwner(context, input.logSourceId),
            input.logSourceId
          )
        ),
        testSource: api.testSource.handler(async ({ input, context }) =>
          this.sources.sendTest(
            actorOf(context).userId,
            await sourceOwner(context, input.logSourceId),
            input.logSourceId
          )
        ),
        rotateSourceToken: api.rotateSourceToken.handler(async ({ input, context }) =>
          this.sources.rotateToken(
            actorOf(context).userId,
            await sourceOwner(context, input.logSourceId),
            input.logSourceId
          )
        ),
        savedSearches: api.savedSearches.handler(async ({ input, context }) => {
          const searches = await this.savedSearches.list(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, titleCursor),
          });
          return pageOf(searches, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        createSavedSearch: api.createSavedSearch.handler(async ({ input, context }) => {
          const created = await this.savedSearches.create(actorOf(context).userId, input.teamId, {
            title: input.title,
            query: input.query,
          });
          setLocation(context, `/api/v1/saved-log-searches/${created.id}`);
          return created;
        }),
        removeSavedSearch: api.removeSavedSearch.handler(async ({ input, context }) => {
          const userId = actorOf(context).userId;
          const teamId = await this.access.teamOf(
            "saved_log_search",
            input.savedLogSearchId,
            userId
          );
          return this.savedSearches.remove(userId, teamId, input.savedLogSearchId);
        }),
        alerts: api.alerts.handler(async ({ input, context }) => {
          const alerts = await this.alerts.list(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, titleCursor),
          });
          return pageOf(alerts, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        previewAlert: api.previewAlert.handler(async ({ input, context }) => {
          const { teamId, ...condition } = input;
          return this.alerts.preview(actorOf(context).userId, teamId, condition);
        }),
        createAlert: api.createAlert.handler(async ({ input, context }) => {
          const { teamId, ...rule } = input;
          const created = await this.alerts.create(actorOf(context).userId, teamId, rule);
          setLocation(context, `/api/v1/log-alerts/${created.id}`);
          return created;
        }),
        updateAlert: api.updateAlert.handler(async ({ input, context }) => {
          const { logAlertId, ...changes } = input;
          return this.alerts.update(
            actorOf(context).userId,
            await alertOwner(context, logAlertId),
            logAlertId,
            changes
          );
        }),
        removeAlert: api.removeAlert.handler(async ({ input, context }) =>
          this.alerts.remove(
            actorOf(context).userId,
            await alertOwner(context, input.logAlertId),
            input.logAlertId
          )
        ),
      });
  }
}
