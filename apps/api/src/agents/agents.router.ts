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
import { agentsContract, type Agent } from "../contract/agents.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { AgentsService } from "./agents.service.js";

const agentCursor = z.object({ title: z.string(), id: z.string() });
const snapshotCursor = z.object({ observedAt: z.string(), id: z.string() });

function concise(agent: Agent) {
  const { id, uri, webUrl, title, createdAt, updatedAt, teamId, resourceId } = agent;
  const { kind, status, platform, version, lastSeenAt } = agent;
  return {
    id,
    uri,
    webUrl,
    title,
    createdAt,
    updatedAt,
    teamId,
    resourceId,
    kind,
    status,
    platform,
    version,
    lastSeenAt,
  };
}

@Injectable()
export class AgentsRouter {
  constructor(
    private readonly agents: AgentsService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(agentsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, agentId: string) =>
      this.access.teamOf("agent", agentId, actorOf(context).userId);
    return implement(agentsContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) => {
          const rows = await this.agents.list(actorOf(context).userId, input.teamId, {
            ...(input.kind ? { kind: input.kind } : {}),
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, agentCursor),
          });
          const items = input.responseFormat === "detailed" ? rows : rows.map(concise);
          return pageOf(items, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        get: api.get.handler(async ({ input, context }) =>
          this.agents.get(
            actorOf(context).userId,
            await owner(context, input.agentId),
            input.agentId
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.agents.create(actorOf(context).userId, input.teamId, input);
          setLocation(context, `/api/v1/agents/${created.agent.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.agents.update(
            actorOf(context).userId,
            await owner(context, input.agentId),
            input.agentId,
            input
          )
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.agents.revoke(
            actorOf(context).userId,
            await owner(context, input.agentId),
            input.agentId
          )
        ),
        rotateKey: api.rotateKey.handler(async ({ input, context }) =>
          this.agents.rotate(
            actorOf(context).userId,
            await owner(context, input.agentId),
            input.agentId
          )
        ),
        snapshots: api.snapshots.handler(async ({ input, context }) => {
          const snapshots = await this.agents.snapshots(
            actorOf(context).userId,
            await owner(context, input.agentId),
            input.agentId,
            { limit: input.limit + 1, after: decodeCursor(input.cursor, snapshotCursor) }
          );
          return pageOf(snapshots, input.limit, (last) => ({
            observedAt: last.observedAt,
            id: last.id,
          }));
        }),
      });
  }
}
