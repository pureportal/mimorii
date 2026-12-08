import {
  logLevels,
  logQueryDirections,
  logQueryLimits,
  logQueryMaxEntries,
} from "@mimorii/contracts";
import { id, operation, timestamp } from "@pureportal/api";
import * as z from "zod";
import { logEntry } from "./logs.js";
import { name, teamId, UNTRUSTED } from "./shared.js";

const TAG = "Logs";
const AREA = "logs";

const levelCounts = z.partialRecord(z.enum(logLevels), z.number().int().min(0));

const logRange = {
  teamId,
  query: z
    .string()
    .max(logQueryLimits.queryLength)
    .optional()
    .describe(
      'Log query, for example {service="api", level="error"} |= "timeout". Empty matches everything.'
    ),
  from: timestamp.optional().describe("Start of the range. Defaults to one hour before to."),
  to: timestamp
    .optional()
    .describe("End of the range. Defaults to now. Ranges cover at most 90 days."),
};

export const logVolume = z.object({
  from: timestamp,
  to: timestamp,
  stepSeconds: z.number().int(),
  total: z.number().int().min(0),
  levels: levelCounts,
  buckets: z.array(
    z.object({ start: timestamp, total: z.number().int().min(0), levels: levelCounts })
  ),
});

export const logPattern = z.object({
  pattern: z.string().describe(UNTRUSTED),
  count: z.number().int().min(0),
  levels: levelCounts,
  firstSeen: timestamp,
  lastSeen: timestamp,
  sample: z.string().describe(UNTRUSTED),
  trend: z.array(z.number().int().min(0)),
});

export const logQueriesContract = {
  search: operation({
    method: "GET",
    path: "/log-entries",
    operationId: "search_logs",
    summary: "Search logs",
    description:
      "Finds a team's log entries matching a query in a time range, newest first unless direction is forward. Narrow the query with labels from get_log_labels.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["grep logs", "log lines", "tail logs"],
  })
    .input(
      z.object({
        ...logRange,
        direction: z.enum(logQueryDirections).default("backward"),
        cursor: z.string().max(80).optional(),
        limit: z.coerce.number().int().min(1).max(logQueryMaxEntries).default(500),
      })
    )
    .output(z.object({ items: z.array(logEntry), nextCursor: z.string().nullable() })),
  volume: operation({
    method: "GET",
    path: "/log-entries/volume",
    operationId: "get_log_volume",
    summary: "Get log volume",
    description: "Counts matching log entries per level over time.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object(logRange))
    .output(logVolume),
  patterns: operation({
    method: "GET",
    path: "/log-entries/patterns",
    operationId: "get_log_patterns",
    summary: "Get log patterns",
    description:
      "Groups recent matching log entries into message patterns with counts, levels and a trend, most frequent first.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...logRange, limit: z.coerce.number().int().min(1).max(200).default(50) }))
    .output(
      z.object({
        sampled: z.number().int().min(0),
        limited: z.boolean(),
        patterns: z.array(logPattern),
      })
    ),
  fields: operation({
    method: "GET",
    path: "/log-entries/fields",
    operationId: "get_log_fields",
    summary: "Get log fields",
    description:
      "Lists the attribute fields of recent matching log entries with their most common values.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object(logRange))
    .output(
      z.object({
        sampled: z.number().int().min(0),
        fields: z.array(
          z.object({
            name: z.string(),
            count: z.number().int().min(0),
            numeric: z.boolean(),
            values: z.array(z.object({ value: z.string(), count: z.number().int().min(0) })),
          })
        ),
      })
    ),
  labels: operation({
    method: "GET",
    path: "/log-entries/labels",
    operationId: "get_log_labels",
    summary: "Get log labels",
    description:
      "Lists the stream labels seen in a time range with their values and stream counts.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ teamId, from: logRange.from, to: logRange.to }))
    .output(
      z.object({
        labels: z.array(
          z.object({
            name: z.string(),
            valueCount: z.number().int().min(0),
            values: z.array(z.object({ value: z.string(), streams: z.number().int().min(0) })),
          })
        ),
      })
    ),
  context: operation({
    method: "GET",
    path: "/log-entries/{logEntryId}/context",
    operationId: "get_log_context",
    summary: "Get log context",
    description: "Returns the entries of the same stream right before and after one log entry.",
    tag: TAG,
    area: AREA,
  })
    .input(
      z.object({
        teamId,
        logEntryId: id.describe("Log entry ID from search_logs."),
        limit: z.coerce.number().int().min(1).max(100).default(25),
      })
    )
    .output(z.object({ before: z.array(logEntry), entry: logEntry, after: z.array(logEntry) })),
  incident: operation({
    method: "GET",
    path: "/incidents/{incidentId}/logs",
    operationId: "get_incident_logs",
    summary: "Get incident logs",
    description:
      "Returns log volume and the most severe patterns from 15 minutes before an incident started until 15 minutes after it ended, for its log alert and its resources with a log query. unlinkedResources lists resources without one.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
  })
    .input(
      z.object({ incidentId: id.describe("Incident ID. Find incidents with search_incidents.") })
    )
    .output(
      z.object({
        from: timestamp,
        to: timestamp,
        streams: z.array(
          z.object({
            label: z.string(),
            query: z.string(),
            volume: logVolume,
            patterns: z.array(logPattern),
          })
        ),
        unlinkedResources: z.array(z.object({ id, name })),
      })
    ),
};
