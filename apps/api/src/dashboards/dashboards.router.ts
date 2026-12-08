import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { actorOf, guard, setLocation, type ApiContext } from "@pureportal/api";
import { titlePage } from "../common/title-page.js";
import { dashboardsContract } from "../contract/dashboards.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { fromSnakeDashboardItem } from "@mimorii/contracts";
import { toApiDashboard, toApiDashboardSummary, toApiPublicDashboard } from "./dashboard-api.js";
import { DashboardsService } from "./dashboards.service.js";

@Injectable()
export class DashboardsRouter {
  constructor(
    private readonly dashboards: DashboardsService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(dashboardsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, id: string) =>
      this.access.teamOf("dashboard", id, actorOf(context).userId);
    const noStore = (context: ApiContext) => context.resHeaders?.set("cache-control", "no-store");
    return implement(dashboardsContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) => {
          const dashboards = await this.dashboards.list(actorOf(context).userId, input.teamId);
          return titlePage(dashboards.map(toApiDashboardSummary), input.limit, input.cursor);
        }),
        get: api.get.handler(async ({ input, context }) =>
          toApiDashboard(
            await this.dashboards.get(
              actorOf(context).userId,
              await owner(context, input.dashboardId),
              input.dashboardId
            )
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          noStore(context);
          const { dashboard, accessKey } = await this.dashboards.create(
            actorOf(context).userId,
            input.teamId,
            {
              name: input.title,
              slug: input.slug,
              accessMode: input.accessMode,
              items: input.items.map(fromSnakeDashboardItem),
            }
          );
          setLocation(context, `/api/v1/dashboards/${dashboard.id}`);
          return { ...toApiDashboard(dashboard), accessKey };
        }),
        update: api.update.handler(async ({ input, context }) => {
          noStore(context);
          const { dashboardId, title, items, ...settings } = input;
          const { dashboard, accessKey } = await this.dashboards.update(
            actorOf(context).userId,
            await owner(context, dashboardId),
            dashboardId,
            {
              ...settings,
              ...(title === undefined ? {} : { name: title }),
              ...(items === undefined ? {} : { items: items.map(fromSnakeDashboardItem) }),
            }
          );
          return { ...toApiDashboard(dashboard), accessKey };
        }),
        remove: api.remove.handler(async ({ input, context }) =>
          this.dashboards.remove(
            actorOf(context).userId,
            await owner(context, input.dashboardId),
            input.dashboardId
          )
        ),
        rotateAccessKey: api.rotateAccessKey.handler(async ({ input, context }) => {
          noStore(context);
          return this.dashboards.regenerateAccessKey(
            actorOf(context).userId,
            await owner(context, input.dashboardId),
            input.dashboardId
          );
        }),
        revokeAccessKey: api.revokeAccessKey.handler(async ({ input, context }) =>
          this.dashboards.revokeAccessKey(
            actorOf(context).userId,
            await owner(context, input.dashboardId),
            input.dashboardId
          )
        ),
        publicView: api.publicView.handler(async ({ input, context }) => {
          noStore(context);
          context.resHeaders?.set("referrer-policy", "no-referrer");
          return toApiPublicDashboard(
            await this.dashboards.view(
              input.dashboardId,
              context.actor ? { id: context.actor.userId } : undefined,
              context.reqHeaders?.get("x-dashboard-key") ?? undefined
            )
          );
        }),
      });
  }
}
