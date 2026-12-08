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
import { resourceAlertsContract } from "../contract/resource-alerts.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { ResourceAlertsService } from "./resource-alerts.service.js";

const alertCursor = z.object({ title: z.string(), id: z.string() });

@Injectable()
export class ResourceAlertsRouter {
  constructor(
    private readonly alerts: ResourceAlertsService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(resourceAlertsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const userOf = (context: ApiContext) => actorOf(context).userId;
    return implement(resourceAlertsContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) => {
          const teamId = await this.access.teamOf("resource", input.resourceId, userOf(context));
          const items = await this.alerts.list(userOf(context), teamId, input.resourceId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, alertCursor),
          });
          return pageOf(items, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        create: api.create.handler(async ({ input, context }) => {
          const teamId = await this.access.teamOf("resource", input.resourceId, userOf(context));
          const created = await this.alerts.create(
            userOf(context),
            teamId,
            input.resourceId,
            input
          );
          setLocation(context, `/api/v1/resource-alerts/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.alerts.update(
            userOf(context),
            await this.access.teamOf("resource_alert", input.alertId, userOf(context)),
            input.alertId,
            input
          )
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.alerts.remove(
            userOf(context),
            await this.access.teamOf("resource_alert", input.alertId, userOf(context)),
            input.alertId
          )
        ),
      });
  }
}
