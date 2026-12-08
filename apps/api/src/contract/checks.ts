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
import { checkBulkActions, checkTypes, monitorStatuses } from "@mimorii/contracts";
import * as z from "zod";
import { checkConfig, checkConfigInput } from "./check-config.js";
import { teamId, untrustedText } from "./shared.js";

const TAG = "Checks";
const AREA = "monitoring";
const FIND = "Find checks with search_checks.";

const execution = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("direct") }),
  z.strictObject({
    kind: z.literal("agent"),
    agentId: id.describe("Desktop agent that runs the check. Find agents with list_agents."),
  }),
]);
const metrics = z.record(
  z.string().max(100),
  z.union([z.number(), z.string().max(2_000), z.boolean(), z.null()])
);

const checkFields = {
  teamId: id,
  resourceId: id,
  type: z.enum(checkTypes),
  status: z.enum(monitorStatuses),
  enabled: z.boolean(),
  lastCheckedAt: timestamp.nullable(),
  lastLatencyMs: z.number().min(0).nullable(),
  lastMessage: untrustedText(2_000).nullable(),
};

export const checkSummary = entity(checkFields);

export const check = entity({
  ...checkFields,
  intervalSeconds: z.number().int(),
  timeoutMs: z.number().int(),
  failureThreshold: z.number().int(),
  recoveryThreshold: z.number().int(),
  config: checkConfig,
  execution,
  secretConfigured: z.boolean(),
  consecutiveFailures: z.number().int().min(0),
  nextCheckAt: timestamp.nullable(),
  lastStatusCode: z.number().int().nullable(),
  agentOffline: z.boolean(),
  latestMetrics: metrics,
  passing24h: z.number().min(0).max(100).nullable(),
  passing30d: z.number().min(0).max(100).nullable(),
});

export const checkResult = z.object({
  id,
  checkId: id,
  triggeredIncidentId: id.nullable(),
  status: z.enum(["up", "degraded", "down"]),
  latencyMs: z.number().min(0).nullable(),
  statusCode: z.number().int().nullable(),
  message: untrustedText(2_000).nullable(),
  metrics,
  checkedAt: timestamp,
});

const checkSettings = {
  resourceId: id.describe("Resource the check belongs to. Find resources with search_resources."),
  title: title.max(100),
  type: z.enum(checkTypes),
  config: checkConfigInput,
  execution,
  secret: z
    .string()
    .max(2_048)
    .nullable()
    .optional()
    .describe("Secret header value for HTTP checks or password for database checks."),
  intervalSeconds: z.number().int().min(30).max(86_400).optional(),
  timeoutMs: z.number().int().min(250).max(30_000).optional(),
  failureThreshold: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe("Consecutive failed runs before the check alerts."),
  recoveryThreshold: z.number().int().min(1).max(10).optional(),
  enabled: z.boolean().optional(),
};

const createCheckInput = z.object({ teamId, ...checkSettings });
const updateCheckInput = z.object({
  checkId: id,
  ...z.object(checkSettings).partial().shape,
});
const batchInput = z.object({
  teamId,
  action: z.enum(checkBulkActions),
  ids: z.array(id).min(1).max(500),
});

export type CheckSettings = Omit<z.infer<typeof createCheckInput>, "teamId">;
export type CheckChanges = Omit<z.infer<typeof updateCheckInput>, "checkId">;
export type CheckBatch = Omit<z.infer<typeof batchInput>, "teamId">;

export const checksContract = {
  search: operation({
    method: "GET",
    path: "/checks",
    operationId: "search_checks",
    summary: "Search checks",
    description:
      "Lists a team's monitoring checks (HTTP, TCP, DNS, ping, TLS, domain, host and more) with their current status, by name. Filter by resource or by words in the name.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["monitors", "uptime checks", "health checks", "probes"],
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
    .output(page(z.union([check, checkSummary]))),
  get: operation({
    method: "GET",
    path: "/checks/{checkId}",
    operationId: "get_check",
    summary: "Get a check",
    description: `Reads one check with its settings, schedule, latest metrics and pass rates. ${FIND}`,
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ checkId: id }))
    .output(check),
  create: operation({
    method: "POST",
    path: "/checks",
    operationId: "create_check",
    summary: "Create a check",
    description:
      "Adds a monitoring check to a resource. Host, disk and docker checks run on the resource's desktop agent; the other types run from Mimorii or an assigned agent.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    synonyms: ["add monitor", "monitor a URL"],
  })
    .input(createCheckInput)
    .output(check),
  update: operation({
    method: "PATCH",
    path: "/checks/{checkId}",
    operationId: "update_check",
    summary: "Update a check",
    description:
      "Changes a check's settings, schedule or thresholds, or pauses it with enabled false.",
    tag: TAG,
    area: AREA,
  })
    .input(updateCheckInput)
    .output(check),
  remove: operation({
    method: "DELETE",
    path: "/checks/{checkId}",
    operationId: "delete_check",
    summary: "Delete a check",
    description: "Deletes a check and its results.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ checkId: id }))
    .output(z.void()),
  batch: operation({
    method: "POST",
    path: "/checks/batch",
    operationId: "batch_update_checks",
    summary: "Run, pause, enable or delete checks",
    description:
      "Applies one action to up to 500 checks: run queues them now, pause and enable toggle them, delete removes them. Returns how many checks changed.",
    tag: TAG,
    area: AREA,
    confirm: true,
    destructive: true,
    synonyms: ["bulk pause", "pause all monitors"],
  })
    .input(batchInput)
    .output(z.object({ affected: z.number().int().min(0) })),
  history: operation({
    method: "GET",
    path: "/checks/{checkId}/history",
    operationId: "get_check_history",
    summary: "Get check results",
    description: `Lists a check's results, newest first, with status, latency, status code and message. Narrow with from and to. ${FIND}`,
    tag: TAG,
    area: AREA,
    synonyms: ["results", "response times", "latency"],
  })
    .input(
      z.object({
        checkId: id,
        from: timestamp.optional(),
        to: timestamp.optional(),
        ...cursorQuery,
      })
    )
    .output(page(checkResult)),
  run: operation({
    method: "POST",
    path: "/checks/{checkId}/run",
    operationId: "run_check",
    summary: "Run a check now",
    description:
      "Runs a check immediately. Direct checks return the new result; agent checks are queued for their agent.",
    tag: TAG,
    area: AREA,
    synonyms: ["test monitor", "check now"],
  })
    .input(z.object({ checkId: id }))
    .output(
      z.object({
        queued: z.boolean(),
        taskId: id.nullable(),
        result: checkResult.nullable(),
      })
    ),
};
