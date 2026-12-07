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
import { maintenanceContract } from "../contract/maintenance.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { MaintenanceService } from "./maintenance.service.js";

const maintenanceCursor = z.object({ startsAt: z.string(), id: z.string() });

@Injectable()
export class MaintenanceRouter {
  constructor(
    private readonly maintenance: MaintenanceService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(maintenanceContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, maintenanceWindowId: string) =>
      this.access.teamOf("maintenance_window", maintenanceWindowId, actorOf(context).userId);
    return implement(maintenanceContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) => {
          const windows = await this.maintenance.list(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, maintenanceCursor),
          });
          return pageOf(windows, input.limit, (last) => ({
            startsAt: last.startsAt,
            id: last.id,
          }));
        }),
        get: api.get.handler(async ({ input, context }) =>
          this.maintenance.get(
            actorOf(context).userId,
            await owner(context, input.maintenanceWindowId),
            input.maintenanceWindowId
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.maintenance.create(
            actorOf(context).userId,
            input.teamId,
            input
          );
          setLocation(context, `/api/v1/maintenance-windows/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.maintenance.update(
            actorOf(context).userId,
            await owner(context, input.maintenanceWindowId),
            input.maintenanceWindowId,
            input
          )
        ),
        cancel: api.cancel.handler(async ({ input, context }) =>
          this.maintenance.cancel(
            actorOf(context).userId,
            await owner(context, input.maintenanceWindowId),
            input.maintenanceWindowId
          )
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.maintenance.remove(
            actorOf(context).userId,
            await owner(context, input.maintenanceWindowId),
            input.maintenanceWindowId
          )
        ),
      });
  }
}
