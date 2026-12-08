import { logIngestionLimits, logRetentionDayOptions } from "@mimorii/contracts";
import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import * as z from "zod";
import { teamId, teamQuery } from "./shared.js";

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

export type LogSource = z.infer<typeof logSource>;
export type LogSettings = z.infer<typeof logSettings>;
export type LogSourceChanges = { title?: string; labels?: Record<string, string> };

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
};
