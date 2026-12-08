import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import {
  actorOf,
  decodeCursor,
  guard,
  pageOf,
  streamDownload,
  type ApiContext,
} from "@pureportal/api";
import { exportDatasetIds, fromSnakeCase, snakeCase } from "@mimorii/contracts";
import * as z from "zod";
import { AnalyticsService } from "../analytics/analytics.service.js";
import { AuditEventsService } from "../audit/audit-events.service.js";
import { isoTimestamp } from "../common/entity-links.js";
import { reportsContract } from "../contract/reports.js";
import { ExportsService } from "../exports/exports.service.js";
import { httpErrors } from "../pureportal/http-errors.js";

const auditCursor = z.object({ createdAt: z.string(), id: z.string() });
const datasetCursor = z.object({ id: z.string() });

function wholeSeconds(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}

@Injectable()
export class ReportsRouter {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly auditEvents: AuditEventsService,
    private readonly exports: ExportsService
  ) {}

  create() {
    const api = implement(reportsContract).$context<ApiContext>().use(guard).use(httpErrors);
    return implement(reportsContract)
      .$context<ApiContext>()
      .router({
        overview: api.overview.handler(async ({ input, context }) => {
          const overview = await this.analytics.overview(actorOf(context).userId, input.teamId);
          return {
            ...overview,
            statusTimeline: overview.statusTimeline.map((point) => ({
              ...point,
              bucket: isoTimestamp(point.bucket),
            })),
            latencyTimeline: overview.latencyTimeline.map((point) => ({
              ...point,
              bucket: isoTimestamp(point.bucket),
            })),
          };
        }),
        availability: api.availability.handler(async ({ input, context }) => {
          const report = await this.analytics.report(actorOf(context).userId, input.teamId, {
            ...(input.from ? { from: input.from } : {}),
            ...(input.to ? { to: input.to } : {}),
            ...(input.resourceId ? { resourceId: input.resourceId } : {}),
            ...(input.checkId ? { checkId: input.checkId } : {}),
          });
          return {
            ...report,
            meanTimeToRecoverySeconds: wholeSeconds(report.meanTimeToRecoverySeconds),
            meanTimeBetweenFailuresSeconds: wholeSeconds(report.meanTimeBetweenFailuresSeconds),
          };
        }),
        auditEvents: api.auditEvents.handler(async ({ input, context }) => {
          const events = await this.auditEvents.list(actorOf(context).userId, input.teamId, {
            limit: input.limit + 1,
            after: decodeCursor(input.cursor, auditCursor),
            ...(input.action ? { action: input.action } : {}),
          });
          return pageOf(events, input.limit, (last) => ({
            createdAt: last.createdAt,
            id: last.id,
          }));
        }),
        exports: api.exports.handler(async ({ input, context }) => {
          const after = decodeCursor(input.cursor, datasetCursor);
          const datasets = (await this.exports.catalog(actorOf(context).userId, input.teamId))
            .map((dataset) => ({
              ...dataset,
              id: snakeCase(dataset.id),
            }))
            .filter((dataset) => !after || dataset.id > after.id)
            .sort((left, right) => left.id.localeCompare(right.id));
          return pageOf(datasets.slice(0, input.limit + 1), input.limit, (last) => ({
            id: last.id,
          }));
        }),
        download: api.download.handler(async ({ input, context }) => {
          const prepared = await this.exports.prepare(
            actorOf(context).userId,
            input.teamId,
            fromSnakeCase(exportDatasetIds, input.dataset),
            {
              format: input.format,
              ...(input.from ? { from: input.from } : {}),
              ...(input.to ? { to: input.to } : {}),
              ...(input.resourceId ? { resourceId: input.resourceId } : {}),
              ...(input.checkId ? { checkId: input.checkId } : {}),
            }
          );
          return streamDownload(prepared.body, {
            name: prepared.filename,
            type: prepared.mediaType,
          });
        }),
      });
  }
}
