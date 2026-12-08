import {
  cursorQuery,
  entity,
  id,
  operation,
  page,
  responseFormat,
  timestamp,
  title,
} from "@pureportal/api";
import { checkStatuses, heartbeatEventTypes } from "@mimorii/contracts";
import * as z from "zod";
import { teamId, untrustedText } from "./shared.js";

const TAG = "Heartbeats";
const AREA = "monitoring";
const FIND = "Find heartbeats with search_heartbeats.";

const metadata = z.record(
  z.string().max(64),
  z.union([untrustedText(500), z.number(), z.boolean(), z.null()])
);
const eventType = z.enum(heartbeatEventTypes);

const heartbeatFields = {
  teamId: id,
  resourceId: id,
  resourceName: z.string().max(200),
  status: z.enum(checkStatuses),
  enabled: z.boolean(),
  lastPingAt: timestamp.nullable(),
  nextDeadlineAt: timestamp.nullable(),
  lastMessage: untrustedText(500).nullable(),
};

export const heartbeatSummary = entity(heartbeatFields);

export const heartbeat = entity({
  ...heartbeatFields,
  intervalSeconds: z.number().int(),
  graceSeconds: z.number().int(),
  maxRuntimeSeconds: z.number().int().nullable(),
  lastStartedAt: timestamp.nullable(),
  runningSince: timestamp.nullable(),
  nextExpectedAt: timestamp.nullable(),
  lastDurationMs: z.number().min(0).nullable(),
  lastEventType: eventType.nullable(),
  lastSuccessAt: timestamp.nullable(),
  statusSince: timestamp.nullable(),
  latestMetadata: metadata,
  timeline: z
    .array(
      z.object({
        start: timestamp,
        succeeded: z.number().int().min(0),
        failed: z.number().int().min(0),
        missed: z.number().int().min(0),
      })
    )
    .max(24),
  runs30d: z.number().int().min(0),
  successfulRuns30d: z.number().int().min(0),
  successRate30d: z.number().min(0).max(100).nullable(),
  averageDurationMs30d: z.number().min(0).nullable(),
});

export const heartbeatEvent = z.object({
  id,
  heartbeatId: id,
  type: eventType,
  durationMs: z.number().min(0).nullable(),
  message: untrustedText(500).nullable(),
  metadata,
  occurredAt: timestamp,
  receivedAt: timestamp,
});

export const heartbeatWithToken = z.object({
  heartbeat,
  pingToken: z.string().describe("Secret for the ping URLs. It is shown only once."),
  pingUrl: z.url().describe("POST here when the job succeeds; append /start or /fail."),
});

const heartbeatSettings = {
  resourceId: id.describe(
    "Resource the heartbeat belongs to. Find resources with search_resources."
  ),
  title: title.max(100),
  intervalSeconds: z
    .number()
    .int()
    .min(60)
    .max(2_592_000)
    .describe("Expected time between successful pings."),
  graceSeconds: z.number().int().min(0).max(86_400).optional(),
  maxRuntimeSeconds: z
    .number()
    .int()
    .min(60)
    .max(2_592_000)
    .nullable()
    .optional()
    .describe("Longest a started run may take before it counts as missed."),
  enabled: z.boolean().optional(),
};

const createHeartbeatInput = z.object({ teamId, ...heartbeatSettings });
const updateHeartbeatInput = z.object({
  heartbeatId: id,
  ...z.object(heartbeatSettings).partial().shape,
});

export type HeartbeatSettings = Omit<z.infer<typeof createHeartbeatInput>, "teamId">;
export type HeartbeatChanges = Omit<z.infer<typeof updateHeartbeatInput>, "heartbeatId">;

export const heartbeatsContract = {
  search: operation({
    method: "GET",
    path: "/heartbeats",
    operationId: "search_heartbeats",
    summary: "Search heartbeats",
    description:
      "Lists a team's heartbeat monitors (cron jobs and apps that ping Mimorii) with their status, by name. Filter by resource or by words in the name.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["cron monitors", "scheduled jobs", "dead man's switch", "pings"],
  })
    .input(
      z.object({
        teamId,
        resourceId: id.optional(),
        query: z.string().max(200).optional(),
        ...cursorQuery,
        responseFormat,
      })
    )
    .output(page(z.union([heartbeat, heartbeatSummary]))),
  get: operation({
    method: "GET",
    path: "/heartbeats/{heartbeatId}",
    operationId: "get_heartbeat",
    summary: "Get a heartbeat",
    description: `Reads one heartbeat with its schedule, deadline, last 24 hours and 30-day success rate. ${FIND}`,
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ heartbeatId: id }))
    .output(heartbeat),
  create: operation({
    method: "POST",
    path: "/heartbeats",
    operationId: "create_heartbeat",
    summary: "Create a heartbeat",
    description:
      "Adds a heartbeat monitor to a resource and returns its ping URL. A run that does not ping within the interval plus grace opens an incident.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    synonyms: ["monitor a cron job", "add ping monitor"],
  })
    .input(createHeartbeatInput)
    .output(heartbeatWithToken),
  update: operation({
    method: "PATCH",
    path: "/heartbeats/{heartbeatId}",
    operationId: "update_heartbeat",
    summary: "Update a heartbeat",
    description:
      "Changes a heartbeat's schedule, grace or resource, or pauses it with enabled false.",
    tag: TAG,
    area: AREA,
  })
    .input(updateHeartbeatInput)
    .output(heartbeat),
  remove: operation({
    method: "DELETE",
    path: "/heartbeats/{heartbeatId}",
    operationId: "delete_heartbeat",
    summary: "Delete a heartbeat",
    description: "Deletes a heartbeat monitor and its history.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ heartbeatId: id }))
    .output(z.void()),
  history: operation({
    method: "GET",
    path: "/heartbeats/{heartbeatId}/history",
    operationId: "get_heartbeat_history",
    summary: "Get heartbeat events",
    description: `Lists a heartbeat's starts, successes, failures and misses, newest first. ${FIND}`,
    tag: TAG,
    area: AREA,
    synonyms: ["job runs", "ping log"],
  })
    .input(z.object({ heartbeatId: id, ...cursorQuery }))
    .output(page(heartbeatEvent)),
  rotateToken: operation({
    method: "POST",
    path: "/heartbeats/{heartbeatId}/rotate-token",
    operationId: "rotate_heartbeat_token",
    summary: "Rotate a heartbeat token",
    description:
      "Replaces a heartbeat's ping token. Jobs using the old ping URL stop counting until they use the new one.",
    tag: TAG,
    area: AREA,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ heartbeatId: id }))
    .output(heartbeatWithToken),
};
