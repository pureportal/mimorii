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
import { objectivesContract } from "../contract/objectives.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { ObjectivesService } from "./objectives.service.js";

const objectiveCursor = z.object({ title: z.string(), id: z.string() });

@Injectable()
export class ObjectivesRouter {
  constructor(
    private readonly objectives: ObjectivesService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(objectivesContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, objectiveId: string) =>
      this.access.teamOf("objective", objectiveId, actorOf(context).userId);
    return implement(objectivesContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) => {
          const objectives = await this.objectives.list(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, objectiveCursor),
          });
          return pageOf(objectives, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.objectives.create(
            actorOf(context).userId,
            input.teamId,
            input
          );
          setLocation(context, `/api/v1/objectives/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.objectives.update(
            actorOf(context).userId,
            await owner(context, input.objectiveId),
            input.objectiveId,
            input
          )
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.objectives.remove(
            actorOf(context).userId,
            await owner(context, input.objectiveId),
            input.objectiveId
          )
        ),
      });
  }
}
