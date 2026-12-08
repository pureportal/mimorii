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
import {
  agentCapabilities,
  agentCollectionInterval,
  agentKinds,
  agentStatuses,
  desktopAgentPlatforms,
  mobileBatteryHealthValues,
  mobileBatteryPowerSources,
  mobileNetworkTransports,
  mobileThermalStatuses,
} from "@mimorii/contracts";
import * as z from "zod";
import { snakeEnum, teamId, untrustedText } from "./shared.js";

const TAG = "Agents";
const AREA = "monitoring";
const FIND = "Find agents with list_agents.";

const bytes = z.number().min(0);

export const mobileDeviceStatus = z.object({
  observedAt: timestamp,
  device: z.object({
    manufacturer: untrustedText(100),
    model: untrustedText(100),
    androidRelease: untrustedText(40),
    apiLevel: z.number().int(),
    securityPatch: untrustedText(40).nullable(),
  }),
  agent: z.object({ appVersion: untrustedText(40), buildNumber: z.number().int() }),
  uptimeSeconds: z.number().int().min(0),
  battery: z.object({
    percent: z.number().min(0).max(100).nullable(),
    charging: z.boolean().nullable(),
    powerSource: z.enum(mobileBatteryPowerSources),
    health: snakeEnum(mobileBatteryHealthValues).nullable(),
    temperatureCelsius: z.number().nullable(),
  }),
  memory: z.object({ totalBytes: bytes, availableBytes: bytes, lowMemory: z.boolean() }),
  storage: z.object({ totalBytes: bytes, availableBytes: bytes }),
  connectivity: z.object({
    connected: z.boolean(),
    internetValidated: z.boolean(),
    metered: z.boolean(),
    roaming: z.boolean().nullable(),
    vpn: z.boolean(),
    transport: z.enum(mobileNetworkTransports),
  }),
  power: z.object({
    batterySaver: z.boolean(),
    deviceIdle: z.boolean(),
    backgroundRestricted: z.boolean().nullable(),
  }),
  thermalStatus: z.enum(mobileThermalStatuses).nullable(),
});

const agentFields = {
  teamId: id,
  resourceId: id,
  kind: z.enum(agentKinds),
  status: z.enum(agentStatuses),
  platform: untrustedText(100).nullable(),
  version: untrustedText(100).nullable(),
  lastSeenAt: timestamp.nullable(),
};

export const agentSummary = entity(agentFields);

export const agent = entity({
  ...agentFields,
  collectionIntervalSeconds: z.number().int(),
  capabilities: z.array(snakeEnum(agentCapabilities)),
  deviceStatus: mobileDeviceStatus
    .nullable()
    .describe("Latest battery, memory, storage and network readings of a mobile agent."),
});

export const agentWithKey = z.object({
  agent,
  enrollmentKey: z.string().describe("Secret the agent enrolls with. It is shown only once."),
});

const container = z.object({
  id: z.string().max(128),
  name: untrustedText(255),
  image: untrustedText(500),
  state: z.enum(["created", "running", "paused", "restarting", "exited", "dead", "unknown"]),
  health: z.enum(["healthy", "unhealthy", "starting", "none"]),
  restartCount: z.number().int().min(0),
  cpuPercent: z.number().min(0),
  memoryUsedBytes: bytes,
  memoryLimitBytes: bytes,
  networkReceivedBytes: bytes,
  networkTransmittedBytes: bytes,
  blockReadBytes: bytes,
  blockWrittenBytes: bytes,
  composeProject: untrustedText(255).nullable(),
  composeService: untrustedText(255).nullable(),
  ports: z.array(untrustedText(100)),
  startedAt: timestamp.nullable(),
});

export const hostSnapshot = z.object({
  id,
  observedAt: timestamp,
  hostname: untrustedText(255),
  platform: untrustedText(100),
  version: untrustedText(100),
  uptimeSeconds: z.number().int().min(0),
  cpuPercent: z.number().min(0),
  loadAverage: z.number().min(0),
  memoryUsedBytes: bytes,
  memoryTotalBytes: bytes,
  swapUsedBytes: bytes,
  swapTotalBytes: bytes,
  processCount: z.number().int().min(0),
  networkReceivedBytes: bytes,
  networkTransmittedBytes: bytes,
  disks: z.array(z.object({ mount: untrustedText(260), usedBytes: bytes, totalBytes: bytes })),
  technologies: z.array(
    z.object({
      name: untrustedText(80),
      category: z.enum([
        "runtime",
        "framework",
        "database",
        "proxy",
        "container",
        "protocol",
        "other",
      ]),
      version: untrustedText(80).nullable(),
    })
  ),
  containerRuntime: z
    .object({ engineVersion: untrustedText(100), containers: z.array(container) })
    .nullable(),
});

const collectionIntervalSeconds = z
  .number()
  .int()
  .min(agentCollectionInterval.minimumSeconds)
  .max(agentCollectionInterval.maximumSeconds)
  .describe("Seconds between reports. Mobile agents report at most every 900 seconds.");

const createAgentInput = z.object({
  teamId,
  kind: z.enum(agentKinds),
  platform: z
    .enum(desktopAgentPlatforms)
    .optional()
    .describe("Operating system of a desktop agent. Required for desktop agents."),
  title: title
    .max(100)
    .optional()
    .describe("Name of the new host or device. Omit when resourceId is given."),
  resourceId: id
    .optional()
    .describe(
      "Host or device resource whose agent is replaced. Find resources with search_resources."
    ),
  collectionIntervalSeconds: collectionIntervalSeconds.optional(),
});

const updateAgentInput = z.object({
  agentId: id,
  title: title.max(100).optional(),
  collectionIntervalSeconds: collectionIntervalSeconds.optional(),
});

export type AgentSettings = Omit<z.infer<typeof createAgentInput>, "teamId">;
export type AgentChanges = Omit<z.infer<typeof updateAgentInput>, "agentId">;
export type Agent = z.infer<typeof agent>;
export type HostSnapshotItem = z.infer<typeof hostSnapshot>;

export const agentsContract = {
  list: operation({
    method: "GET",
    path: "/agents",
    operationId: "list_agents",
    summary: "List agents",
    description:
      "Lists a team's desktop and mobile agents with their status, by host or device name. Filter by kind.",
    tag: TAG,
    area: AREA,
    synonyms: ["collectors", "installed agents", "devices"],
  })
    .input(
      z.object({ teamId, kind: z.enum(agentKinds).optional(), ...cursorQuery, responseFormat })
    )
    .output(page(z.union([agent, agentSummary]))),
  get: operation({
    method: "GET",
    path: "/agents/{agentId}",
    operationId: "get_agent",
    summary: "Get an agent",
    description: `Reads one agent with its capabilities, report interval and, for mobile agents, the latest device readings. ${FIND}`,
    tag: TAG,
    area: AREA,
    synonyms: ["device status", "battery level"],
  })
    .input(z.object({ agentId: id }))
    .output(agent),
  create: operation({
    method: "POST",
    path: "/agents",
    operationId: "create_agent",
    summary: "Create an agent",
    description:
      "Creates a desktop or mobile agent with a new host or device resource, or replaces the agent of an existing one, and returns its enrollment key.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    synonyms: ["install agent", "enroll device", "add server agent"],
  })
    .input(createAgentInput)
    .output(agentWithKey),
  update: operation({
    method: "PATCH",
    path: "/agents/{agentId}",
    operationId: "update_agent",
    summary: "Update an agent",
    description: `Renames an agent's host or device, or changes how often it reports. ${FIND}`,
    tag: TAG,
    area: AREA,
  })
    .input(updateAgentInput)
    .output(agent),
  remove: operation({
    method: "DELETE",
    path: "/agents/{agentId}",
    operationId: "delete_agent",
    summary: "Revoke an agent",
    description:
      "Revokes an agent. The installed agent stops reporting; its resource and history stay.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ agentId: id }))
    .output(z.void()),
  rotateKey: operation({
    method: "POST",
    path: "/agents/{agentId}/rotate-key",
    operationId: "rotate_agent_key",
    summary: "Rotate an agent key",
    description:
      "Replaces an agent's enrollment key. The installed agent stops reporting until it enrolls with the new key.",
    tag: TAG,
    area: AREA,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ agentId: id }))
    .output(z.object({ enrollmentKey: z.string() })),
  snapshots: operation({
    method: "GET",
    path: "/agents/{agentId}/snapshots",
    operationId: "list_agent_snapshots",
    summary: "List host snapshots",
    description: `Lists a desktop agent's host readings (CPU, memory, disks, technologies, containers), newest first. ${FIND}`,
    tag: TAG,
    area: AREA,
    synonyms: ["host metrics", "containers", "disk usage", "processes"],
  })
    .input(z.object({ agentId: id, ...cursorQuery }))
    .output(page(hostSnapshot)),
};
