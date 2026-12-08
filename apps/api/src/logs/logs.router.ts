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
import { LogSettingsService } from "./log-settings.service.js";
import { LogSourcesService } from "./log-sources.service.js";

const sourceCursor = z.object({ title: z.string(), id: z.string() });

@Injectable()
export class LogsRouter {
  constructor(
    private readonly settings: LogSettingsService,
    private readonly sources: LogSourcesService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(logsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const sourceOwner = (context: ApiContext, logSourceId: string) =>
      this.access.teamOf("log_source", logSourceId, actorOf(context).userId);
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
            after: decodeCursor(input.cursor, sourceCursor),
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
      });
  }
}
