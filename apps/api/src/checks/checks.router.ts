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
import { checksContract } from "../contract/checks.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { CheckOrchestratorService } from "./check-orchestrator.service.js";
import { ChecksService, type Check } from "./checks.service.js";

const checkCursor = z.object({ title: z.string(), id: z.string() });
const resultCursor = z.object({ checkedAt: z.string(), id: z.string() });

function concise(check: Check) {
  const { id, uri, webUrl, title, createdAt, updatedAt, teamId, resourceId, type, status } = check;
  const { enabled, lastCheckedAt, lastLatencyMs, lastMessage } = check;
  return {
    id,
    uri,
    webUrl,
    title,
    createdAt,
    updatedAt,
    teamId,
    resourceId,
    type,
    status,
    enabled,
    lastCheckedAt,
    lastLatencyMs,
    lastMessage,
  };
}

@Injectable()
export class ChecksRouter {
  constructor(
    private readonly checks: ChecksService,
    private readonly orchestrator: CheckOrchestratorService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(checksContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, checkId: string) =>
      this.access.teamOf("check", checkId, actorOf(context).userId);
    return implement(checksContract)
      .$context<ApiContext>()
      .router({
        search: api.search.handler(async ({ input, context }) => {
          const rows = await this.checks.list(actorOf(context).userId, input.teamId, {
            ...(input.resourceId ? { resourceId: input.resourceId } : {}),
            ...(input.query ? { query: input.query } : {}),
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, checkCursor),
          });
          const items = input.responseFormat === "detailed" ? rows : rows.map(concise);
          return pageOf(items, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        get: api.get.handler(async ({ input, context }) =>
          this.checks.get(
            actorOf(context).userId,
            await owner(context, input.checkId),
            input.checkId
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.checks.create(actorOf(context).userId, input.teamId, input);
          setLocation(context, `/api/v1/checks/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.checks.update(
            actorOf(context).userId,
            await owner(context, input.checkId),
            input.checkId,
            input
          )
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.checks.remove(
            actorOf(context).userId,
            await owner(context, input.checkId),
            input.checkId
          )
        ),
        batch: api.batch.handler(async ({ input, context }) =>
          this.checks.bulk(actorOf(context).userId, input.teamId, input)
        ),
        history: api.history.handler(async ({ input, context }) => {
          const results = await this.checks.history(
            actorOf(context).userId,
            await owner(context, input.checkId),
            input.checkId,
            {
              ...(input.from ? { from: input.from } : {}),
              ...(input.to ? { to: input.to } : {}),
              limit: input.limit + 1,
              after: decodeCursor(input.cursor, resultCursor),
            }
          );
          return pageOf(results, input.limit, (last) => ({
            checkedAt: last.checkedAt,
            id: last.id,
          }));
        }),
        run: api.run.handler(async ({ input, context }) =>
          this.orchestrator.runNow(
            actorOf(context).userId,
            await owner(context, input.checkId),
            input.checkId
          )
        ),
      });
  }
}
