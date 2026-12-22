import {
  dashboardAccessModes,
  dashboardIncidentLimits,
  dashboardMetrics,
  dashboardWidths,
  dashboardWindowDays,
  incidentImpacts,
  incidentStatuses,
  monitorStatuses,
} from "@mimorii/contracts";
import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import * as z from "zod";
import { integerChoice, snakeEnum, teamId, teamQuery } from "./shared.js";

const TAG = "Dashboards";
const AREA = "dashboards";

const dashboardId = id.describe("Dashboard ID. Find dashboards with list_dashboards.");
const metric = snakeEnum(dashboardMetrics);
const width = integerChoice(dashboardWidths, "Columns the item spans.");
const windowDays = integerChoice(dashboardWindowDays, "Days the item covers.");
const uptimeWindowDays = integerChoice(
  dashboardWindowDays.filter((days) => days !== 1),
  "Days the item covers."
);
const incidentLimit = integerChoice(dashboardIncidentLimits, "Incidents shown at most.");
const accessMode = z
  .enum(dashboardAccessModes)
  .describe(
    "public: anyone with the link; private: team members only; protected: anyone with the link and access key."
  );

const itemBase = {
  id: id.describe("Item ID chosen by the client; keep it when editing the item."),
  title: z.string().trim().min(1).max(80),
  width,
};

export const dashboardItem = z.discriminatedUnion("type", [
  z.object({
    ...itemBase,
    type: z.literal("metric"),
    metric,
    resourceId: id
      .nullable()
      .describe("Resource the metric reads; device metrics need one, team totals take null."),
    windowDays,
  }),
  z.object({
    ...itemBase,
    type: z.literal("uptime"),
    resourceId: id,
    windowDays: uptimeWindowDays,
  }),
  z.object({ ...itemBase, type: z.literal("status"), resourceId: id }),
  z.object({
    ...itemBase,
    type: z.literal("incidents"),
    resourceId: id.nullable().describe("Resource whose incidents are shown; null shows all."),
    limit: incidentLimit,
  }),
]);

const dashboardFields = {
  teamId,
  slug: z.string(),
  accessMode,
  hasAccessKey: z.boolean(),
  itemCount: z.number().int().min(0),
};

export const dashboardSummary = entity(dashboardFields);
export const dashboard = entity({ ...dashboardFields, items: z.array(dashboardItem) });
const dashboardWithKey = dashboard.extend({
  accessKey: z
    .string()
    .nullable()
    .describe("Access key of a protected dashboard, shown only once when it is created."),
});

const viewItemBase = { id, title: z.string(), width };

const publicDashboard = z.object({
  id,
  title: z.string(),
  slug: z.string(),
  updatedAt: timestamp,
  items: z.array(
    z.discriminatedUnion("type", [
      z.object({
        ...viewItemBase,
        type: z.literal("metric"),
        metric,
        windowDays,
        resourceName: z.string().nullable(),
        value: z.number().nullable(),
        format: z.enum(["percent", "milliseconds", "count", "number"]),
        series: z.array(z.object({ observedAt: timestamp, value: z.number() })),
      }),
      z.object({
        ...viewItemBase,
        type: z.literal("uptime"),
        windowDays: uptimeWindowDays,
        resourceName: z.string(),
        uptime: z.number().nullable(),
        dailyUptime: z.array(z.object({ date: z.iso.date(), uptime: z.number().nullable() })),
      }),
      z.object({
        ...viewItemBase,
        type: z.literal("status"),
        resourceName: z.string(),
        status: z.enum(monitorStatuses),
      }),
      z.object({
        ...viewItemBase,
        type: z.literal("incidents"),
        resourceName: z.string().nullable(),
        incidents: z.array(
          z.object({
            id,
            title: z.string(),
            impact: z.enum(incidentImpacts),
            status: z.enum(incidentStatuses),
            startedAt: timestamp,
            resolvedAt: timestamp.nullable(),
            resources: z.array(z.string()),
          })
        ),
      }),
    ])
  ),
});

const dashboardSettings = {
  slug: z
    .string()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .describe("Lowercase words joined by hyphens; part of the dashboard address."),
  items: z.array(dashboardItem).max(24),
};

export type ApiDashboard = z.infer<typeof dashboard>;
export type ApiDashboardSummary = z.infer<typeof dashboardSummary>;
export type ApiDashboardItem = z.infer<typeof dashboardItem>;
export type ApiPublicDashboard = z.infer<typeof publicDashboard>;

export const dashboardsContract = {
  list: operation({
    method: "GET",
    path: "/dashboards",
    operationId: "list_dashboards",
    summary: "List dashboards",
    description: "Lists a team's dashboards with their access mode and item count.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(dashboardSummary)),
  get: operation({
    method: "GET",
    path: "/dashboards/{dashboardId}",
    operationId: "get_dashboard",
    summary: "Get a dashboard",
    description: "Reads a dashboard with the configuration of every item.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ dashboardId }))
    .output(dashboard),
  create: operation({
    method: "POST",
    path: "/dashboards",
    operationId: "create_dashboard",
    summary: "Create a dashboard",
    description:
      "Creates a dashboard of metric, uptime, status and incident items. A protected dashboard returns its access key once.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    scope: "mcp:execute",
    confirm: true,
  })
    .input(
      z.object({
        teamId,
        title: title.max(100),
        slug: dashboardSettings.slug,
        accessMode,
        items: dashboardSettings.items,
      })
    )
    .output(dashboardWithKey),
  update: operation({
    method: "PATCH",
    path: "/dashboards/{dashboardId}",
    operationId: "update_dashboard",
    summary: "Update a dashboard",
    description:
      "Renames a dashboard, changes its access or replaces its items. Switching to protected returns a new access key once.",
    tag: TAG,
    area: AREA,
    scope: "mcp:execute",
    confirm: true,
  })
    .input(
      z.object({
        dashboardId,
        title: title.max(100).optional(),
        slug: dashboardSettings.slug.optional(),
        accessMode: accessMode.optional(),
        items: dashboardSettings.items.optional(),
      })
    )
    .output(dashboardWithKey),
  remove: operation({
    method: "DELETE",
    path: "/dashboards/{dashboardId}",
    operationId: "delete_dashboard",
    summary: "Delete a dashboard",
    description: "Deletes a dashboard; its address stops working.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ dashboardId }))
    .output(z.void()),
  rotateAccessKey: operation({
    method: "POST",
    path: "/dashboards/{dashboardId}/access-key",
    operationId: "rotate_dashboard_access_key",
    summary: "Rotate a dashboard access key",
    description:
      "Creates a new access key for a protected dashboard and returns it once. The old key stops working.",
    tag: TAG,
    area: AREA,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ dashboardId }))
    .output(z.object({ accessKey: z.string() })),
  revokeAccessKey: operation({
    method: "DELETE",
    path: "/dashboards/{dashboardId}/access-key",
    operationId: "revoke_dashboard_access_key",
    summary: "Revoke a dashboard access key",
    description:
      "Removes the access key of a protected dashboard so nobody outside the team can open it.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    destructive: true,
  })
    .input(z.object({ dashboardId }))
    .output(z.void()),
  publicView: operation({
    method: "GET",
    path: "/public-dashboards/{dashboardId}",
    operationId: "get_public_dashboard",
    summary: "View a dashboard",
    description:
      "Returns a dashboard with its current data. Private dashboards need a signed-in team member; protected dashboards need the X-Dashboard-Key header.",
    tag: TAG,
    area: AREA,
    access: "public",
    mcp: "excluded",
    reason: "Viewers open shared dashboards without an account",
  })
    .input(z.object({ dashboardId: id }))
    .output(publicDashboard),
};
