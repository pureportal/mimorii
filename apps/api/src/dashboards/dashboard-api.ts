import {
  snakeCase,
  toSnakeDashboardItem,
  type DashboardConfiguration,
  type DashboardSummary,
  type DashboardView,
} from "@mimorii/contracts";
import { entityLinks, isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type {
  ApiDashboard,
  ApiDashboardSummary,
  ApiPublicDashboard,
} from "../contract/dashboards.js";

export function toApiDashboardSummary(summary: DashboardSummary): ApiDashboardSummary {
  return {
    id: summary.id,
    ...entityLinks("dashboard", summary.id),
    title: summary.name,
    createdAt: isoTimestamp(summary.createdAt),
    updatedAt: isoTimestamp(summary.updatedAt),
    teamId: summary.teamId,
    slug: summary.slug,
    accessMode: summary.accessMode,
    hasAccessKey: summary.hasAccessKey,
    itemCount: summary.itemCount,
  };
}

export function toApiDashboard(configuration: DashboardConfiguration): ApiDashboard {
  return {
    ...toApiDashboardSummary(configuration),
    items: configuration.items.map(toSnakeDashboardItem),
  };
}

export function toApiPublicDashboard(view: DashboardView): ApiPublicDashboard {
  return {
    id: view.id,
    title: view.name,
    slug: view.slug,
    updatedAt: isoTimestamp(view.updatedAt),
    items: view.items.map((item) => {
      switch (item.type) {
        case "metric":
          return {
            ...item,
            metric: snakeCase(item.metric),
            series: item.series.map((point) => ({
              observedAt: isoTimestamp(point.observedAt),
              value: point.value,
            })),
          };
        case "incidents":
          return {
            ...item,
            incidents: item.incidents.map((incident) => ({
              ...incident,
              startedAt: isoTimestamp(incident.startedAt),
              resolvedAt: isoTimestampOrNull(incident.resolvedAt),
            })),
          };
        default:
          return item;
      }
    }),
  };
}
