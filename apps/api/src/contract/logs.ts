import {
  incidentImpacts,
  logAlertComparisons,
  logAlertPendingSeconds,
  logAlertStates,
  logAlertWindowSeconds,
  logIngestionLimits,
  logLevels,
  logQueryLimits,
  logRetentionDayOptions,
  logSavedSearchLimits,
} from "@mimorii/contracts";
import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import * as z from "zod";
import { integerChoice, name, snakeEnum, teamId, teamQuery, UNTRUSTED } from "./shared.js";

const TAG = "Logs";
const AREA = "logs";

const logSourceId = id.describe("Log source ID. Find log sources with list_log_sources.");
const labels = z
  .record(
    z
      .string()
      .regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
      .max(64),
    z.string().min(1).max(logIngestionLimits.labelValueLength)
  )
  .describe(
    `Labels added to every entry from this source, at most ${logIngestionLimits.labelsPerStream}.`
  );

export const ingestionEndpoints = z.object({
  native: z.url(),
  loki: z.url(),
  otlp: z.url(),
});

export const logSettings = z.object({
  retentionDays: z.number().int().min(1),
  enabledAt: timestamp.nullable(),
  endpoints: ingestionEndpoints,
});

export const logSource = entity({
  teamId,
  labels,
  tokenPrefix: z.string(),
  lastReceivedAt: timestamp.nullable(),
  accepted24h: z.number().int().min(0),
  rejected24h: z.number().int().min(0),
  bytes24h: z.number().int().min(0),
  lastError: z.string().nullable(),
  lastErrorAt: timestamp.nullable(),
});

export const logSourceWithToken = z.object({
  logSource,
  token: z.string().describe("Ingestion token. It is shown only once."),
  endpoints: ingestionEndpoints,
});

const logSourceSettings = { title: title.max(100), labels: labels.optional() };

const logAlertId = id.describe("Log alert ID. Find log alerts with list_log_alerts.");
const logQuery = z
  .string()
  .min(1)
  .max(logQueryLimits.queryLength)
  .describe('Log query, for example {service="api"} |= "timeout".');
const comparison = snakeEnum(logAlertComparisons).describe(
  "at_least fires when the window has at least threshold matches; below fires when it has fewer."
);

export const logEntry = z.object({
  id: z.string(),
  streamId: z.string(),
  timestamp,
  receivedAt: timestamp,
  level: z.enum(logLevels),
  message: z.string().describe(UNTRUSTED),
  labels: z.record(z.string(), z.string()),
  attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
});

export const logAlert = entity({
  teamId,
  query: z.string(),
  windowSeconds: z.number().int(),
  comparison,
  threshold: z.number().int(),
  pendingSeconds: z.number().int(),
  impact: z.enum(incidentImpacts),
  resourceId: id.nullable(),
  resourceName: name.nullable(),
  autoResolve: z.boolean(),
  enabled: z.boolean(),
  state: z.enum(logAlertStates),
  pendingSince: timestamp.nullable(),
  firingSince: timestamp.nullable(),
  lastEvaluatedAt: timestamp.nullable(),
  lastError: z.string().nullable(),
  lastMatchCount: z.number().int().nullable(),
  lastMatchedAt: timestamp.nullable(),
  openIncidentId: id.nullable(),
});

export const savedLogSearch = entity({
  teamId,
  query: z.string(),
  createdByName: name.nullable(),
});

const savedLogSearchId = id.describe(
  "Saved log search ID. Find saved log searches with list_saved_log_searches."
);

export const logAlertPreview = z.object({
  matchCount: z.number().int().min(0),
  conditionMet: z.boolean(),
  samples: z.array(logEntry),
});

const logAlertCondition = {
  query: logQuery,
  windowSeconds: integerChoice(logAlertWindowSeconds, "Length of the window that is counted."),
  comparison,
  threshold: z.number().int().min(1).max(100_000),
};

const logAlertSettings = {
  title: title.max(100),
  impact: z.enum(incidentImpacts).describe("Impact of the incident the alert opens."),
  pendingSeconds: integerChoice(
    logAlertPendingSeconds,
    "How long the condition must hold before the alert fires."
  ),
  resourceId: id.nullable().describe("Resource the incident is attached to."),
  autoResolve: z.boolean().describe("Resolve the incident when the condition clears."),
  enabled: z.boolean(),
};

export type LogSource = z.infer<typeof logSource>;
export type LogSettings = z.infer<typeof logSettings>;
export type LogSourceChanges = { title?: string; labels?: Record<string, string> };
export type SavedLogSearch = z.infer<typeof savedLogSearch>;
export type LogAlert = z.infer<typeof logAlert>;
export type LogAlertPreview = z.infer<typeof logAlertPreview>;
export type LogAlertCondition = {
  query: string;
  windowSeconds: number;
  comparison: LogAlert["comparison"];
  threshold: number;
};
export type LogAlertRule = LogAlertCondition & {
  title: string;
  impact: LogAlert["impact"];
  pendingSeconds?: number;
  resourceId?: string | null;
  autoResolve?: boolean;
  enabled?: boolean;
};

export const logsContract = {
  settings: operation({
    method: "GET",
    path: "/teams/{teamId}/log-settings",
    operationId: "get_log_settings",
    summary: "Get log settings",
    description: "Reads how long a team keeps logs and the URLs that log shippers send entries to.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ teamId }))
    .output(logSettings),
  updateSettings: operation({
    method: "PUT",
    path: "/teams/{teamId}/log-settings",
    operationId: "update_log_settings",
    summary: "Change log retention",
    description: `Sets how many days a team keeps logs: ${logRetentionDayOptions.join(", ")}. Older entries are deleted.`,
    tag: TAG,
    area: AREA,
    destructive: true,
  })
    .input(
      z.object({
        teamId,
        retentionDays: z.union(logRetentionDayOptions.map((days) => z.literal(days))),
      })
    )
    .output(logSettings),
  sources: operation({
    method: "GET",
    path: "/log-sources",
    operationId: "list_log_sources",
    summary: "List log sources",
    description:
      "Lists a team's log sources with what each received in the last 24 hours and its last error.",
    tag: TAG,
    area: AREA,
    synonyms: ["log shippers", "ingestion tokens"],
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(logSource)),
  createSource: operation({
    method: "POST",
    path: "/log-sources",
    operationId: "create_log_source",
    summary: "Create a log source",
    description:
      "Creates a log source and returns its ingestion token and the URLs to send entries to. A team has at most 50 sources.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(z.object({ teamId, ...logSourceSettings }))
    .output(logSourceWithToken),
  updateSource: operation({
    method: "PATCH",
    path: "/log-sources/{logSourceId}",
    operationId: "update_log_source",
    summary: "Update a log source",
    description: "Renames a log source or replaces its labels.",
    tag: TAG,
    area: AREA,
  })
    .input(
      z.object({
        logSourceId,
        title: logSourceSettings.title.optional(),
        labels: labels.optional(),
      })
    )
    .output(logSource),
  removeSource: operation({
    method: "DELETE",
    path: "/log-sources/{logSourceId}",
    operationId: "delete_log_source",
    summary: "Delete a log source",
    description: "Deletes a log source; shippers using its token are rejected from then on.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ logSourceId }))
    .output(z.void()),
  testSource: operation({
    method: "POST",
    path: "/log-sources/{logSourceId}/test",
    operationId: "test_log_source",
    summary: "Send a test entry",
    description: "Stores one test entry through a log source to check the pipeline.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ logSourceId }))
    .output(logSource),
  rotateSourceToken: operation({
    method: "POST",
    path: "/log-sources/{logSourceId}/rotate-token",
    operationId: "rotate_log_source_token",
    summary: "Rotate a log source token",
    description:
      "Replaces a log source's ingestion token; shippers using the old token are rejected until they get the new one.",
    tag: TAG,
    area: AREA,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ logSourceId }))
    .output(logSourceWithToken),
  savedSearches: operation({
    method: "GET",
    path: "/saved-log-searches",
    operationId: "list_saved_log_searches",
    summary: "List saved log searches",
    description: "Lists the log queries a team saved, sorted by title.",
    tag: TAG,
    area: AREA,
    synonyms: ["saved queries", "log bookmarks"],
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(savedLogSearch)),
  createSavedSearch: operation({
    method: "POST",
    path: "/saved-log-searches",
    operationId: "create_saved_log_search",
    summary: "Save a log search",
    description: `Saves a log query for the whole team under a unique title. A team has at most ${logSavedSearchLimits.perTeam} saved searches.`,
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(
      z.object({
        teamId,
        title: title.max(logSavedSearchLimits.name),
        query: z
          .string()
          .max(logQueryLimits.queryLength)
          .describe(
            'Log query, for example {service="api"} |= "timeout". Empty matches every entry.'
          ),
      })
    )
    .output(savedLogSearch),
  removeSavedSearch: operation({
    method: "DELETE",
    path: "/saved-log-searches/{savedLogSearchId}",
    operationId: "delete_saved_log_search",
    summary: "Delete a saved log search",
    description: "Deletes a saved log search for everyone in the team.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ savedLogSearchId }))
    .output(z.void()),
  alerts: operation({
    method: "GET",
    path: "/log-alerts",
    operationId: "list_log_alerts",
    summary: "List log alerts",
    description:
      "Lists a team's log alerts with their state (normal, pending, firing, paused), last match count and open incident.",
    tag: TAG,
    area: AREA,
    synonyms: ["log alert rules", "log monitors"],
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(logAlert)),
  previewAlert: operation({
    method: "POST",
    path: "/log-alerts/preview",
    operationId: "preview_log_alert",
    summary: "Preview a log alert",
    description:
      "Counts the matches of a log alert condition over its window right now and returns up to five recent sample entries, without saving anything.",
    tag: TAG,
    area: AREA,
    scope: "mcp:read",
  })
    .input(z.object({ teamId, ...logAlertCondition }))
    .output(logAlertPreview),
  createAlert: operation({
    method: "POST",
    path: "/log-alerts",
    operationId: "create_log_alert",
    summary: "Create a log alert",
    description:
      "Creates a log alert that opens an incident when its condition holds. Needs Mimorii Plus.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(
      z.object({
        teamId,
        ...logAlertCondition,
        ...logAlertSettings,
        pendingSeconds: logAlertSettings.pendingSeconds.optional(),
        resourceId: logAlertSettings.resourceId.optional(),
        autoResolve: logAlertSettings.autoResolve.optional(),
        enabled: logAlertSettings.enabled.optional(),
      })
    )
    .output(logAlert),
  updateAlert: operation({
    method: "PATCH",
    path: "/log-alerts/{logAlertId}",
    operationId: "update_log_alert",
    summary: "Update a log alert",
    description:
      "Changes a log alert. Changing the condition or pausing it resolves the incident it opened.",
    tag: TAG,
    area: AREA,
  })
    .input(
      z.object({
        logAlertId,
        query: logAlertCondition.query.optional(),
        windowSeconds: logAlertCondition.windowSeconds.optional(),
        comparison: logAlertCondition.comparison.optional(),
        threshold: logAlertCondition.threshold.optional(),
        title: logAlertSettings.title.optional(),
        impact: logAlertSettings.impact.optional(),
        pendingSeconds: logAlertSettings.pendingSeconds.optional(),
        resourceId: logAlertSettings.resourceId.optional(),
        autoResolve: logAlertSettings.autoResolve.optional(),
        enabled: logAlertSettings.enabled.optional(),
      })
    )
    .output(logAlert),
  removeAlert: operation({
    method: "DELETE",
    path: "/log-alerts/{logAlertId}",
    operationId: "delete_log_alert",
    summary: "Delete a log alert",
    description: "Deletes a log alert and resolves the incident it opened.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ logAlertId }))
    .output(z.void()),
};
