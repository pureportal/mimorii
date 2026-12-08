import { exportDatasetIds, exportFormatIds } from "@mimorii/contracts";
import { cursorQuery, download, id, operation, page, timestamp } from "@pureportal/api";
import * as z from "zod";
import { snakeEnum, teamId } from "./shared.js";

const TAG = "Reports";
const AREA = "reports";

const teamPath = { teamId };
const percent = z.number().min(0).max(100);
const count = z.number().int().min(0);

export const overview = z.object({
  resources: count,
  checks: count,
  heartbeats: count,
  passing: count,
  warning: count,
  critical: count,
  down: count,
  pending: count,
  paused: count,
  uptime24h: percent.nullable().describe("Availability in percent over the last 24 hours."),
  uptime30d: percent.nullable().describe("Availability in percent over the last 30 days."),
  averageLatencyMs: z.number().nullable(),
  openIncidents: count,
  activeMaintenance: count,
  breachedObjectives: count,
  statusTimeline: z.array(z.object({ bucket: timestamp, up: count, degraded: count, down: count })),
  latencyTimeline: z.array(z.object({ bucket: timestamp, latencyMs: z.number() })),
});

export const availabilityReport = z.object({
  from: timestamp,
  to: timestamp,
  totalResults: count,
  availabilityPercent: percent.nullable(),
  degradedPercent: percent.nullable(),
  latencyP50Ms: z.number().nullable(),
  latencyP95Ms: z.number().nullable(),
  latencyP99Ms: z.number().nullable(),
  meanTimeToRecoverySeconds: z.number().int().nullable(),
  meanTimeBetweenFailuresSeconds: z.number().int().nullable(),
  incidentCount: count,
  daily: z.array(
    z.object({
      date: z.iso.date(),
      up: count,
      degraded: count,
      down: count,
      availabilityPercent: percent.nullable(),
      averageLatencyMs: z.number().nullable(),
    })
  ),
});

export const auditEvent = z.object({
  id,
  action: z.string(),
  subjectType: z.string(),
  subjectId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  actorName: z.string().nullable(),
  createdAt: timestamp,
});

const dataset = snakeEnum(exportDatasetIds);

export const exportDataset = z.object({
  id: dataset,
  label: z.string(),
  usesTimeRange: z.boolean(),
  filters: z.array(z.string()).describe("Query parameters that narrow the dataset."),
  formats: z.array(z.enum(exportFormatIds)),
});

export type Overview = z.infer<typeof overview>;
export type AvailabilityReport = z.infer<typeof availabilityReport>;
export type AuditEvent = z.infer<typeof auditEvent>;

export const reportsContract = {
  overview: operation({
    method: "GET",
    path: "/teams/{teamId}/overview",
    operationId: "get_team_overview",
    summary: "Get a team overview",
    description:
      "Summarizes a team's monitoring right now: monitor counts by status, uptime over 24 hours and 30 days, open incidents, active maintenance and breached objectives, with hourly timelines for the last 24 hours.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["health", "status", "dashboard", "summary"],
  })
    .input(z.object(teamPath))
    .output(overview),
  availability: operation({
    method: "GET",
    path: "/teams/{teamId}/availability-report",
    operationId: "get_availability_report",
    summary: "Get an availability report",
    description:
      "Reports availability, latency percentiles, recovery times and daily results for a team, a resource or a check. Covers the last 30 days unless from and to say otherwise; a range spans at most 366 days.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["uptime", "sla", "latency", "mttr", "mtbf"],
  })
    .input(
      z.object({
        ...teamPath,
        from: timestamp.optional(),
        to: timestamp.optional(),
        resourceId: id.optional().describe("Limit the report to one resource."),
        checkId: id.optional().describe("Limit the report to one availability check."),
      })
    )
    .output(availabilityReport),
  auditEvents: operation({
    method: "GET",
    path: "/teams/{teamId}/audit-events",
    operationId: "list_audit_events",
    summary: "List audit events",
    description:
      "Lists who changed what in a team, newest first. Needs the admin role and Mimorii Plus.",
    tag: TAG,
    area: AREA,
    synonyms: ["history", "activity", "changes", "log"],
  })
    .input(
      z.object({
        ...teamPath,
        ...cursorQuery,
        action: z
          .string()
          .max(100)
          .optional()
          .describe("Only events with this action, e.g. check.updated."),
      })
    )
    .output(page(auditEvent)),
  exports: operation({
    method: "GET",
    path: "/teams/{teamId}/exports",
    operationId: "list_exports",
    summary: "List exports",
    description: "Lists the datasets you can download from a team, with their formats and filters.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamPath, ...cursorQuery }))
    .output(page(exportDataset)),
  download: operation({
    method: "GET",
    path: "/teams/{teamId}/exports/{dataset}",
    operationId: "download_export",
    summary: "Download an export",
    description: "Downloads a dataset as CSV, JSON or NDJSON.",
    tag: TAG,
    area: AREA,
    mcp: "excluded",
    reason: "File download",
    download: ["text/csv", "application/json", "application/x-ndjson"],
  })
    .input(
      z.object({
        ...teamPath,
        dataset,
        format: z.enum(exportFormatIds).default("csv"),
        from: timestamp.optional(),
        to: timestamp.optional(),
        resourceId: id.optional(),
        checkId: id.optional(),
      })
    )
    .output(download),
};
