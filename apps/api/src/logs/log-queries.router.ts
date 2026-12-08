import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { actorOf, guard, type ApiContext } from "@pureportal/api";
import { logQueriesContract } from "../contract/log-queries.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { IncidentLogsService } from "./incident-logs.service.js";
import { LogInsightsService } from "./log-insights.service.js";
import type { LogRangeInput } from "./log-time-window.js";
import { LogsQueryService } from "./logs-query.service.js";

function logRange(input: { query?: string; from?: string; to?: string }): LogRangeInput {
  return {
    ...(input.query ? { query: input.query } : {}),
    ...(input.from ? { from: input.from } : {}),
    ...(input.to ? { to: input.to } : {}),
  };
}

@Injectable()
export class LogQueriesRouter {
  constructor(
    private readonly logs: LogsQueryService,
    private readonly insights: LogInsightsService,
    private readonly incidentLogs: IncidentLogsService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(logQueriesContract).$context<ApiContext>().use(guard).use(httpErrors);
    return implement(logQueriesContract)
      .$context<ApiContext>()
      .router({
        search: api.search.handler(async ({ input, context, signal }) => {
          const result = await this.logs.entries(
            actorOf(context).userId,
            input.teamId,
            {
              ...logRange(input),
              limit: input.limit,
              direction: input.direction,
              ...(input.cursor ? { cursor: input.cursor } : {}),
            },
            signal
          );
          return { items: result.entries, nextCursor: result.nextCursor };
        }),
        volume: api.volume.handler(async ({ input, context, signal }) =>
          this.logs.volume(actorOf(context).userId, input.teamId, logRange(input), signal)
        ),
        patterns: api.patterns.handler(async ({ input, context, signal }) =>
          this.insights.patterns(
            actorOf(context).userId,
            input.teamId,
            { ...logRange(input), limit: input.limit },
            signal
          )
        ),
        fields: api.fields.handler(async ({ input, context, signal }) =>
          this.insights.fields(actorOf(context).userId, input.teamId, logRange(input), signal)
        ),
        labels: api.labels.handler(async ({ input, context }) => ({
          labels: await this.logs.labels(actorOf(context).userId, input.teamId, logRange(input)),
        })),
        context: api.context.handler(async ({ input, context }) =>
          this.logs.context(actorOf(context).userId, input.teamId, input.logEntryId, input.limit)
        ),
        incident: api.incident.handler(async ({ input, context, signal }) => {
          const userId = actorOf(context).userId;
          const teamId = await this.access.teamOf("incident", input.incidentId, userId);
          return this.incidentLogs.forIncident(userId, teamId, input.incidentId, signal);
        }),
      });
  }
}
