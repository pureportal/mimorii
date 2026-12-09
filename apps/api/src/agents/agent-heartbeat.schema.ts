import { agentCapabilities, imageAssetMaxBytes } from "@mimorii/contracts";
import * as z from "zod";

const amount = z.number().min(0);
const instant = z.iso.datetime({ offset: true });

const hostSnapshot = z.strictObject({
  snapshotId: z.uuid(),
  hostname: z.string().min(1).max(255),
  platform: z.string().min(1).max(100),
  version: z.string().min(1).max(40),
  uptimeSeconds: amount,
  cpuPercent: z.number().min(0).max(100),
  loadAverage: amount,
  memoryUsedBytes: amount,
  memoryTotalBytes: amount,
  swapUsedBytes: amount,
  swapTotalBytes: amount,
  processCount: amount,
  networkReceivedBytes: amount,
  networkTransmittedBytes: amount,
  disks: z
    .array(
      z.strictObject({
        mount: z.string().min(1).max(260),
        usedBytes: amount,
        totalBytes: amount,
      })
    )
    .max(128),
  technologies: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(80),
        category: z.enum([
          "runtime",
          "framework",
          "database",
          "proxy",
          "container",
          "protocol",
          "other",
        ]),
        version: z.string().max(80).nullish(),
      })
    )
    .max(64),
  containerRuntime: z
    .strictObject({
      engineVersion: z.string().min(1).max(100),
      containers: z
        .array(
          z.strictObject({
            id: z.string().min(12).max(128),
            name: z.string().min(1).max(255),
            image: z.string().min(1).max(500),
            state: z.enum([
              "created",
              "running",
              "paused",
              "restarting",
              "exited",
              "dead",
              "unknown",
            ]),
            health: z.enum(["healthy", "unhealthy", "starting", "none"]),
            restartCount: z.int().min(0),
            cpuPercent: amount,
            memoryUsedBytes: amount,
            memoryLimitBytes: amount,
            networkReceivedBytes: amount,
            networkTransmittedBytes: amount,
            blockReadBytes: amount,
            blockWrittenBytes: amount,
            composeProject: z.string().min(1).max(255).nullish(),
            composeService: z.string().min(1).max(255).nullish(),
            ports: z.array(z.string()).max(128),
            startedAt: instant.nullish(),
          })
        )
        .max(500),
    })
    .nullish(),
  observedAt: instant,
});

const taskResult = z.strictObject({
  taskId: z.string().min(1).max(100),
  status: z.enum(["up", "degraded", "down"]),
  latencyMs: amount.nullish(),
  statusCode: z.number().min(100).max(599).nullish(),
  message: z.string().max(500).nullish(),
  metrics: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
  checkedAt: instant,
  favicon: z
    .strictObject({
      requestId: z.uuid(),
      status: z.enum(["retrieved", "failed"]),
      dataBase64: z
        .base64()
        .min(1)
        .max(Math.ceil(imageAssetMaxBytes / 3) * 4)
        .optional(),
      message: z.string().min(1).max(500).optional(),
    })
    .optional(),
});

export const agentHeartbeatSchema = z.strictObject({
  agentVersion: z.string().min(1).max(40),
  snapshots: z.array(hostSnapshot),
  results: z.array(taskResult).max(100),
  capabilities: z.array(z.enum(agentCapabilities)).min(1).max(20),
});

export type AgentHeartbeatReport = z.infer<typeof agentHeartbeatSchema>;
export type HostSnapshotReport = z.infer<typeof hostSnapshot>;
export type AgentTaskResultReport = z.infer<typeof taskResult>;
