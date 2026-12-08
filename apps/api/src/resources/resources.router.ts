import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import {
  actorOf,
  ApiError,
  decodeCursor,
  guard,
  pageOf,
  setLocation,
  type ApiContext,
} from "@pureportal/api";
import { resourceMetricNames, snakeCase } from "@mimorii/contracts";
import * as z from "zod";
import { ResourceTelemetryService } from "../common/resource-telemetry.service.js";
import { resourcesContract } from "../contract/resources.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { TechnologiesService } from "../technologies/technologies.service.js";
import { ResourceImagesService } from "./resource-images.service.js";
import { ResourcesService, type Resource } from "./resources.service.js";
import { WebsiteDiscoveryService } from "./website-discovery.service.js";

const resourceCursor = z.object({ title: z.string(), id: z.string() });
const technologyCursor = z.object({ category: z.string(), name: z.string(), id: z.string() });
const DAY_MS = 24 * 60 * 60 * 1_000;

function concise(resource: Resource) {
  const { id, uri, webUrl, title, createdAt, updatedAt, teamId, kind, app, status } = resource;
  const { checksPassing, checksTotal, inMaintenance } = resource;
  return {
    id,
    uri,
    webUrl,
    title,
    createdAt,
    updatedAt,
    teamId,
    kind,
    app,
    status,
    checksPassing,
    checksTotal,
    inMaintenance,
  };
}

@Injectable()
export class ResourcesRouter {
  constructor(
    private readonly resources: ResourcesService,
    private readonly images: ResourceImagesService,
    private readonly discovery: WebsiteDiscoveryService,
    private readonly telemetry: ResourceTelemetryService,
    private readonly technologies: TechnologiesService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(resourcesContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, resourceId: string) =>
      this.access.teamOf("resource", resourceId, actorOf(context).userId);
    return implement(resourcesContract)
      .$context<ApiContext>()
      .router({
        search: api.search.handler(async ({ input, context }) => {
          const rows = await this.resources.list(actorOf(context).userId, input.teamId, {
            ...(input.kind ? { kind: input.kind } : {}),
            ...(input.query ? { query: input.query } : {}),
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, resourceCursor),
          });
          const items = input.responseFormat === "detailed" ? rows : rows.map(concise);
          return pageOf(items, input.limit, (last) => ({ title: last.title, id: last.id }));
        }),
        get: api.get.handler(async ({ input, context }) =>
          this.resources.get(
            actorOf(context).userId,
            await owner(context, input.resourceId),
            input.resourceId
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.resources.create(actorOf(context).userId, input.teamId, input);
          setLocation(context, `/api/v1/resources/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) =>
          this.resources.update(
            actorOf(context).userId,
            await owner(context, input.resourceId),
            input.resourceId,
            input
          )
        ),
        remove: api.remove.handler(async ({ input, context }) =>
          this.resources.remove(
            actorOf(context).userId,
            await owner(context, input.resourceId),
            input.resourceId
          )
        ),
        discover: api.discover.handler(async ({ input, context }) =>
          this.discovery.discover(actorOf(context).userId, input.teamId, input.url)
        ),
        metrics: api.metrics.handler(async ({ input, context }) => {
          const resourceId = input.resourceId;
          await this.resources.get(
            actorOf(context).userId,
            await owner(context, resourceId),
            resourceId
          );
          const to = input.to ? new Date(input.to) : new Date();
          const from = input.from ? new Date(input.from) : new Date(to.getTime() - DAY_MS);
          if (from >= to || to.getTime() - from.getTime() > 90 * DAY_MS) {
            throw new ApiError("invalid_input", "Choose a range of up to 90 days.");
          }
          const series = await this.telemetry.series(
            resourceId,
            from.toISOString(),
            to.toISOString(),
            [...resourceMetricNames]
          );
          return {
            from: from.toISOString(),
            to: to.toISOString(),
            series: series.map(({ metric, points }) => ({ metric: snakeCase(metric), points })),
          };
        }),
        image: api.image.handler(async ({ input, context }) => {
          const image = await this.images.image(
            actorOf(context).userId,
            await owner(context, input.resourceId),
            input.resourceId
          );
          return new File([new Uint8Array(image.image_data)], "resource.png", {
            type: "image/png",
          });
        }),
        replaceImage: api.replaceImage.handler(async ({ input, context }) => ({
          imageUpdatedAt: await this.images.replace(
            actorOf(context).userId,
            await owner(context, input.resourceId),
            input.resourceId,
            Buffer.from(await input.image.arrayBuffer())
          ),
        })),
        refreshFavicon: api.refreshFavicon.handler(async ({ input, context }) =>
          this.images.refreshFavicon(
            actorOf(context).userId,
            await owner(context, input.resourceId),
            input.resourceId
          )
        ),
        technologies: api.technologies.handler(async ({ input, context }) => {
          const items = await this.technologies.list(
            actorOf(context).userId,
            await owner(context, input.resourceId),
            input.resourceId,
            { limit: input.limit + 1, after: decodeCursor(input.cursor, technologyCursor) }
          );
          return pageOf(items, input.limit, (last) => ({
            category: last.category,
            name: last.name,
            id: last.id,
          }));
        }),
      });
  }
}
