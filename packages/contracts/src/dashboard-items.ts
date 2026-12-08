import {
  dashboardIncidentLimits,
  dashboardMetrics,
  dashboardWidths,
  dashboardWindowDays,
  type DashboardItem,
  type DashboardMetric,
} from "./index.js";
import { fromSnakeCase, snakeCase, type SnakeCase } from "./snake-case.js";

interface SnakeDashboardItemBase {
  id: string;
  title: string;
  width: number;
}

export type SnakeDashboardItem =
  | (SnakeDashboardItemBase & {
      type: "metric";
      metric: SnakeCase<DashboardMetric>;
      resourceId: string | null;
      windowDays: number;
    })
  | (SnakeDashboardItemBase & { type: "uptime"; resourceId: string; windowDays: number })
  | (SnakeDashboardItemBase & { type: "status"; resourceId: string })
  | (SnakeDashboardItemBase & { type: "incidents"; resourceId: string | null; limit: number });

const uptimeWindowDays = [7, 30, 90] as const;

function choice<const Choices extends readonly number[]>(
  choices: Choices,
  value: number
): Choices[number] {
  const match = choices.find((option) => option === value);
  if (match === undefined) throw new Error(`Unexpected dashboard value ${value}`);
  return match;
}

export function fromSnakeDashboardItem(item: SnakeDashboardItem): DashboardItem {
  const base = { id: item.id, title: item.title, width: choice(dashboardWidths, item.width) };
  switch (item.type) {
    case "metric":
      return {
        ...base,
        type: "metric",
        metric: fromSnakeCase(dashboardMetrics, item.metric),
        resourceId: item.resourceId,
        windowDays: choice(dashboardWindowDays, item.windowDays),
      };
    case "uptime":
      return {
        ...base,
        type: "uptime",
        resourceId: item.resourceId,
        windowDays: choice(uptimeWindowDays, item.windowDays),
      };
    case "status":
      return { ...base, type: "status", resourceId: item.resourceId };
    case "incidents":
      return {
        ...base,
        type: "incidents",
        resourceId: item.resourceId,
        limit: choice(dashboardIncidentLimits, item.limit),
      };
  }
}

export function toSnakeDashboardItem(item: DashboardItem): SnakeDashboardItem {
  return item.type === "metric" ? { ...item, metric: snakeCase(item.metric) } : item;
}
