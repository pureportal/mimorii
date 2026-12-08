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
import { heartbeatsContract } from "../contract/heartbeats.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { HeartbeatsService, type Heartbeat } from "./heartbeats.service.js";

const heartbeatCursor = z.object({ title: z.string(), id: z.string() });
const eventCursor = z.object({ occurredAt: z.string(), id: z.string() });

function concise(heartbeat: Heartbeat) {
  const { id, uri, webUrl, title, createdAt, updatedAt, teamId, resourceId } = heartbeat;
  const { resourceName, status, enabled, lastPingAt, nextDeadlineAt, lastMessage } = heartbeat;
  return {
    id,
    uri,
    webUrl,
    title,
    createdAt,
    updatedAt,
    teamId,
    resourceId,
    resourceName,
    status,
    enabled,
    lastPingAt,
    nextDeadlineAt,
    lastMessage,
  };
}

@Injectable()
export class HeartbeatsRouter {
  constructor(
    private readonly heartbeats: HeartbeatsService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(heartbeatsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, heartbeatId: string) =>
      this.access.teamOf("heartbeat", heartbeatId, actorOf(context).userId);
    return implement(heartbeatsContract)
      .$context<ApiContext>()
      .router({
        search: api.search.handler(async ({ input, context }) => {
          const rows = await this.heartbeats.list(actorOf(context).userId, input.teamId, {
            ...(input.resourceId ? { resourceId: input.resourceId } : {}),
            ...(input.query ? { query: input.query } : {}),
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, heartbeatCursor),
          });
          const items = input.responseFormat === "detailed" ? rows : rows.map(concise);
          return pageOf(items, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        get: api.get.handler(async ({ input, context }) =>
          this.heartbeats.get(
            actorOf(context).userId,
            await owner(context, input.heartbeatId),
            input.heartbeatId
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.heartbeats.create(
            actorOf(context).userId,
            input.teamId,
            input
          );
          setLocation(context, `/api/v1/heartbeats/${created.heartbeat.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.heartbeats.update(
            actorOf(context).userId,
            await owner(context, input.heartbeatId),
            input.heartbeatId,
            input
          )
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.heartbeats.remove(
            actorOf(context).userId,
            await owner(context, input.heartbeatId),
            input.heartbeatId
          )
        ),
        history: api.history.handler(async ({ input, context }) => {
          const events = await this.heartbeats.history(
            actorOf(context).userId,
            await owner(context, input.heartbeatId),
            input.heartbeatId,
            { limit: input.limit + 1, after: decodeCursor(input.cursor, eventCursor) }
          );
          return pageOf(events, input.limit, (last) => ({
            occurredAt: last.occurredAt,
            id: last.id,
          }));
        }),
        rotateToken: api.rotateToken.handler(async ({ input, context }) =>
          this.heartbeats.rotateToken(
            actorOf(context).userId,
            await owner(context, input.heartbeatId),
            input.heartbeatId
          )
        ),
      });
  }
}
