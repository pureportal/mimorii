import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { actorOf, guard, setLocation, type ApiContext } from "@pureportal/api";
import { createSignedReference } from "../common/crypto.js";
import { titlePage } from "../common/title-page.js";
import { trafficContract } from "../contract/traffic.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { heatmapTokenPrefix } from "./traffic-heatmap-token.js";
import { TrafficReportsService } from "./traffic-reports.service.js";
import { TrafficSitesService } from "./traffic-sites.service.js";

const heatmapLinkLifetimeMs = 60 * 60_000;

@Injectable()
export class TrafficRouter {
  constructor(
    private readonly sites: TrafficSitesService,
    private readonly reports: TrafficReportsService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(trafficContract).$context<ApiContext>().use(guard).use(httpErrors);
    const viewable = async (context: ApiContext, trafficSiteId: string) => {
      const { userId } = actorOf(context);
      const teamId = await this.access.teamOf("traffic_site", trafficSiteId, userId);
      return this.sites.require(userId, teamId, trafficSiteId, "viewer");
    };
    return implement(trafficContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) =>
          titlePage(
            await this.sites.list(actorOf(context).userId, input.teamId),
            input.limit,
            input.cursor
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const { teamId, ...site } = input;
          const created = await this.sites.create(actorOf(context).userId, teamId, site);
          setLocation(context, `/api/v1/traffic-sites/${created.id}`);
          return created;
        }),
        get: api.get.handler(async ({ input, context }) => {
          const { userId } = actorOf(context);
          return this.sites.get(
            userId,
            await this.access.teamOf("traffic_site", input.trafficSiteId, userId),
            input.trafficSiteId
          );
        }),
        update: api.update.handler(async ({ input, context }) => {
          const { trafficSiteId, ...changes } = input;
          const { userId } = actorOf(context);
          return this.sites.update(
            userId,
            await this.access.teamOf("traffic_site", trafficSiteId, userId),
            trafficSiteId,
            changes
          );
        }),
        remove: api.remove.handler(async ({ input, context }) => {
          const { userId } = actorOf(context);
          await this.sites.remove(
            userId,
            await this.access.teamOf("traffic_site", input.trafficSiteId, userId),
            input.trafficSiteId
          );
        }),
        report: api.report.handler(async ({ input, context }) => {
          const { trafficSiteId, ...range } = input;
          await viewable(context, trafficSiteId);
          return this.reports.report(trafficSiteId, range);
        }),
        heatmap: api.heatmap.handler(async ({ input, context }) => {
          const { trafficSiteId, ...query } = input;
          await viewable(context, trafficSiteId);
          return this.reports.heatmap(trafficSiteId, query);
        }),
        live: api.live.handler(async ({ input, context }) => {
          await viewable(context, input.trafficSiteId);
          return this.reports.live(input.trafficSiteId);
        }),
        heatmapLink: api.heatmapLink.handler(async ({ input, context }) => {
          const site = await viewable(context, input.trafficSiteId);
          const expiresAt = Date.now() + heatmapLinkLifetimeMs;
          const token = createSignedReference(heatmapTokenPrefix, `${site.id}~${expiresAt}`);
          const url = new URL(input.path, `https://${site.domains[0]}`);
          url.hash = `mimorii-heatmap=${encodeURIComponent(token)}`;
          return { url: url.toString(), expiresAt: new Date(expiresAt).toISOString() };
        }),
      });
  }
}
