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
import { incidentsContract } from "../contract/incidents.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { IncidentsService, type Incident } from "./incidents.service.js";

const incidentCursor = z.object({ startedAt: z.string(), id: z.string() });

function concise(incident: Incident) {
  const {
    checkId: _checkId,
    checkName: _checkName,
    heartbeatId: _heartbeatId,
    logAlertRuleId: _logAlertRuleId,
    logAlertRuleName: _logAlertRuleName,
    updates: _updates,
    notes: _notes,
    ...summary
  } = incident;
  return summary;
}

@Injectable()
export class IncidentsRouter {
  constructor(
    private readonly incidents: IncidentsService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(incidentsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, incidentId: string) =>
      this.access.teamOf("incident", incidentId, actorOf(context).userId);
    return implement(incidentsContract)
      .$context<ApiContext>()
      .router({
        search: api.search.handler(async ({ input, context }) => {
          const rows = await this.incidents.list(actorOf(context).userId, input.teamId, {
            ...(input.status ? { status: input.status } : {}),
            ...(input.query ? { query: input.query } : {}),
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, incidentCursor),
          });
          const items = input.responseFormat === "detailed" ? rows : rows.map(concise);
          return pageOf(items, input.limit, (last) => ({ startedAt: last.startedAt, id: last.id }));
        }),
        get: api.get.handler(async ({ input, context }) =>
          this.incidents.get(
            actorOf(context).userId,
            await owner(context, input.incidentId),
            input.incidentId
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.incidents.create(actorOf(context).userId, input.teamId, input);
          setLocation(context, `/api/v1/incidents/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.incidents.update(
            actorOf(context).userId,
            await owner(context, input.incidentId),
            input.incidentId,
            input
          )
        ),
        addUpdate: api.addUpdate.handler(async ({ input, context }) => {
          const updated = await this.incidents.addUpdate(
            actorOf(context).userId,
            await owner(context, input.incidentId),
            input.incidentId,
            input
          );
          setLocation(context, `/api/v1/incidents/${updated.id}`);
          return updated;
        }),
        addNote: api.addNote.handler(async ({ input, context }) => {
          const updated = await this.incidents.addNote(
            actorOf(context).userId,
            await owner(context, input.incidentId),
            input.incidentId,
            input.body
          );
          setLocation(context, `/api/v1/incidents/${updated.id}`);
          return updated;
        }),
        acknowledge: api.acknowledge.handler(async ({ input, context }) =>
          this.incidents.acknowledge(
            actorOf(context).userId,
            await owner(context, input.incidentId),
            input.incidentId
          )
        ),
      });
  }
}
