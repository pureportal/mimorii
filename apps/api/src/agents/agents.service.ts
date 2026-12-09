import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  agentCollectionInterval,
  agentCapabilitiesByKind,
  mobileAgentCollectionInterval,
  hostMaintenanceDefaults,
  snakeCase,
  type AgentHeartbeatResponse,
  type AgentPollResponse,
  type AgentTask,
  type CheckType,
  type AgentCapability,
  type AgentKind,
  type DesktopAgentPlatform,
  type DiskCheckConfig,
  type HostCheckConfig,
  type HostSnapshot,
  type MobileDeviceStatus,
  type ResourceAlertMetric,
  type ResourceAlertOperator,
} from "@mimorii/contracts";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { AuditService } from "../common/audit.service.js";
import { reconcileAgentRelationships } from "../common/agent-relationships.js";
import { resolveAgentStatus } from "../common/agent-status.js";
import { createSecret, decryptConfiguration, hashSecret } from "../common/crypto.js";
import { entityLinks, isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type { Agent, AgentChanges, AgentSettings, HostSnapshotItem } from "../contract/agents.js";
import { DatabaseService } from "../database/database.service.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import type { AuthenticatedAgent } from "./agent-auth.js";
import type {
  AgentHeartbeatReport,
  AgentTaskResultReport,
  HostSnapshotReport,
} from "./agent-heartbeat.schema.js";
import { ResultsService } from "../checks/results.service.js";
import { TechnologiesService } from "../technologies/technologies.service.js";
import { MobileDeviceStatusService } from "./mobile-device-status.service.js";
import { ResourceImagesService } from "../resources/resource-images.service.js";

interface AgentRow {
  id: string;
  team_id: string;
  resource_id: string;
  resource_name: string;
  kind: AgentKind;
  collection_interval_seconds: number;
  platform: string | null;
  version: string | null;
  capabilities_json: string;
  last_seen_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SnapshotRow {
  id: string;
  snapshot_json: string;
  observed_at: string;
}

interface AgentListOptions {
  kind?: AgentKind;
  limit: number;
  after?: { title: string; id: string } | null;
}

interface SnapshotListOptions {
  limit: number;
  after?: { observedAt: string; id: string } | null;
}

interface TaskRow {
  id: string;
  check_id: string;
  payload_json: string;
  status: string;
  issued_at: string;
  encrypted_secret: string | null;
  check_enabled: boolean | number;
  favicon_request_id: string | null;
}

interface AgentResourceRow {
  id: string;
  kind: "host" | "device" | "service";
}

const defaultDeviceAlerts = [
  {
    name: "Low battery",
    metric: "batteryPercent",
    operator: "lessThan",
    threshold: 15,
    recoveryThreshold: 25,
  },
  {
    name: "Battery overheating",
    metric: "batteryTemperatureCelsius",
    operator: "greaterThanOrEqual",
    threshold: 45,
    recoveryThreshold: 40,
  },
  {
    name: "Storage almost full",
    metric: "storagePercent",
    operator: "greaterThan",
    threshold: 90,
    recoveryThreshold: 85,
  },
] satisfies Array<{
  name: string;
  metric: ResourceAlertMetric;
  operator: ResourceAlertOperator;
  threshold: number;
  recoveryThreshold: number;
}>;

@Injectable()
export class AgentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly access: TeamAccessService,
    private readonly audit: AuditService,
    private readonly results: ResultsService,
    private readonly technologies: TechnologiesService,
    private readonly mobileDeviceStatuses: MobileDeviceStatusService,
    private readonly images: ResourceImagesService
  ) {}

  async list(userId: string, teamId: string, options: AgentListOptions): Promise<Agent[]> {
    await this.access.require(userId, teamId, "viewer");
    const clauses = ["a.team_id = ?", "a.revoked_at IS NULL"];
    const parameters: Array<string | number> = [teamId];
    if (options.kind) {
      clauses.push("a.kind = ?");
      parameters.push(options.kind);
    }
    if (options.after) {
      clauses.push("(LOWER(r.name), a.id) > (LOWER(?), ?)");
      parameters.push(options.after.title, options.after.id);
    }
    const rows = await this.database.all<AgentRow>(
      `SELECT a.*, r.name AS resource_name FROM agents a
       JOIN resources r ON r.id = a.resource_id
       WHERE ${clauses.join(" AND ")} ORDER BY LOWER(r.name), a.id LIMIT ?`,
      ...parameters,
      options.limit
    );
    const mobileStatuses = await this.mobileDeviceStatuses.latestByAgentIds(
      rows.filter((row) => row.kind === "mobile").map((row) => row.id)
    );
    return rows.map((row) => this.map(row, mobileStatuses.get(row.id) ?? null));
  }

  async get(userId: string, teamId: string, id: string): Promise<Agent> {
    await this.access.require(userId, teamId, "viewer");
    const row = await this.requireRow(teamId, id);
    return this.map(row, row.kind === "mobile" ? await this.mobileDeviceStatuses.latest(id) : null);
  }

  async create(
    userId: string,
    teamId: string,
    input: AgentSettings
  ): Promise<{ agent: Agent; enrollmentKey: string }> {
    await this.access.require(userId, teamId, "admin");
    if (input.kind === "desktop" && !input.platform) {
      throw new BadRequestException("Desktop agent platform is required");
    }
    if (input.kind === "mobile" && input.platform) {
      throw new BadRequestException("Mobile agents do not use a desktop platform");
    }
    if (!input.resourceId && !input.title?.trim()) {
      throw new BadRequestException("Agent name is required");
    }
    const id = randomUUID();
    const resourceId = input.resourceId ?? id;
    const hostCheckId = input.kind === "desktop" ? randomUUID() : null;
    const diskCheckId = input.kind === "desktop" ? randomUUID() : null;
    const enrollmentKey = createSecret("mim_agent");
    const now = new Date().toISOString();
    const collectionIntervalSeconds = this.collectionInterval(
      input.kind,
      input.collectionIntervalSeconds
    );
    const capabilities = [...agentCapabilitiesByKind[input.kind]];
    await this.database.transaction(async () => {
      if (input.resourceId) {
        const resource = await this.database.get<AgentResourceRow>(
          "SELECT id, kind FROM resources WHERE id = ? AND team_id = ? FOR UPDATE",
          resourceId,
          teamId
        );
        const expectedKind = input.kind === "mobile" ? "device" : "host";
        if (!resource || resource.kind !== expectedKind) {
          throw new BadRequestException(`Select an available ${expectedKind} resource`);
        }
        const assigned = await this.database.get<{ id: string }>(
          "SELECT id FROM agents WHERE resource_id = ? AND revoked_at IS NULL",
          resourceId
        );
        if (assigned) throw new BadRequestException("Resource already has an agent");
      } else {
        await this.database.run(
          `INSERT INTO resources
           (id, team_id, name, kind, description, tags_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, NULL, '[]', ?, ?)`,
          resourceId,
          teamId,
          input.title!.trim(),
          input.kind === "mobile" ? "device" : "host",
          now,
          now
        );
      }
      await this.database.run(
        `INSERT INTO agents
         (id, team_id, resource_id, key_hash, kind, capabilities_json,
          collection_interval_seconds, platform, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        teamId,
        resourceId,
        hashSecret(enrollmentKey),
        input.kind,
        JSON.stringify(capabilities),
        collectionIntervalSeconds,
        input.platform ?? null,
        now,
        now
      );
      await reconcileAgentRelationships(this.database, resourceId);
      if (input.kind === "mobile") {
        await this.insertDefaultDeviceAlerts(teamId, resourceId, userId, now);
      }
      if (hostCheckId && diskCheckId && input.platform) {
        const existingTypes = input.resourceId
          ? new Set(
              (
                await this.database.all<{ type: CheckType }>(
                  "SELECT type FROM checks WHERE resource_id = ? AND type IN ('host', 'disk')",
                  resourceId
                )
              ).map((check) => check.type)
            )
          : new Set<CheckType>();
        if (!existingTypes.has("host")) {
          await this.database.run(
            `INSERT INTO checks
             (id, team_id, resource_id, name, type, config_json, agent_id, encrypted_secret,
              interval_seconds, timeout_ms, failure_threshold, recovery_threshold, enabled,
              current_status, next_check_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'host', ?, ?, NULL, ?, ?, ?, ?, 1, 'pending', ?, ?, ?)`,
            hostCheckId,
            teamId,
            resourceId,
            "Host health",
            JSON.stringify(this.defaultHostCheckConfig(input.platform)),
            id,
            60,
            30_000,
            2,
            1,
            now,
            now,
            now
          );
        }
        if (!existingTypes.has("disk")) {
          await this.database.run(
            `INSERT INTO checks
             (id, team_id, resource_id, name, type, config_json, agent_id, encrypted_secret,
              interval_seconds, timeout_ms, failure_threshold, recovery_threshold, enabled,
              current_status, next_check_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'disk', ?, ?, NULL, ?, ?, ?, ?, 1, 'pending', ?, ?, ?)`,
            diskCheckId,
            teamId,
            resourceId,
            "Disk usage",
            JSON.stringify(this.defaultDiskCheckConfig(input.platform)),
            id,
            60,
            5_000,
            2,
            1,
            now,
            now,
            now
          );
        }
      }
    });
    await this.audit.record({
      teamId,
      userId,
      action: "agent.created",
      subjectType: "agent",
      subjectId: id,
      metadata: {
        kind: input.kind,
        ...(input.platform ? { platform: input.platform } : {}),
        ...(input.resourceId ? { replacement: true } : {}),
      },
    });
    return { agent: this.map(await this.requireRow(teamId, id), null), enrollmentKey };
  }

  async update(userId: string, teamId: string, id: string, input: AgentChanges): Promise<Agent> {
    await this.access.require(userId, teamId, "admin");
    const agent = await this.requireRow(teamId, id);
    const name = typeof input.title === "string" ? input.title.trim() : agent.resource_name;
    const collectionIntervalSeconds =
      typeof input.collectionIntervalSeconds === "number"
        ? this.collectionInterval(agent.kind, input.collectionIntervalSeconds)
        : agent.collection_interval_seconds;
    const updatedAt = new Date().toISOString();
    await this.database.transaction(async () => {
      await this.database.run(
        "UPDATE resources SET name = ?, updated_at = ? WHERE id = ? AND team_id = ?",
        name,
        updatedAt,
        agent.resource_id,
        teamId
      );
      await this.database.run(
        `UPDATE agents SET collection_interval_seconds = ?, updated_at = ?
         WHERE id = ? AND team_id = ? AND revoked_at IS NULL`,
        collectionIntervalSeconds,
        updatedAt,
        id,
        teamId
      );
    });
    await this.audit.record({
      teamId,
      userId,
      action: "agent.updated",
      subjectType: "agent",
      subjectId: id,
      metadata: { name, collectionIntervalSeconds },
    });
    return this.map(
      await this.requireRow(teamId, id),
      agent.kind === "mobile" ? await this.mobileDeviceStatuses.latest(id) : null
    );
  }

  async rotate(userId: string, teamId: string, id: string) {
    await this.access.require(userId, teamId, "admin");
    await this.requireRow(teamId, id);
    const enrollmentKey = createSecret("mim_agent");
    await this.database.run(
      "UPDATE agents SET key_hash = ?, updated_at = ? WHERE id = ? AND team_id = ?",
      hashSecret(enrollmentKey),
      new Date().toISOString(),
      id,
      teamId
    );
    await this.audit.record({
      teamId,
      userId,
      action: "agent.key_rotated",
      subjectType: "agent",
      subjectId: id,
    });
    return { enrollmentKey };
  }

  async revoke(userId: string, teamId: string, id: string): Promise<void> {
    await this.access.require(userId, teamId, "admin");
    const agent = await this.requireRow(teamId, id);
    const now = new Date().toISOString();
    const result = await this.database.transaction(async () => {
      const revoked = await this.database.run(
        "UPDATE agents SET revoked_at = ?, updated_at = ? WHERE id = ? AND team_id = ? AND revoked_at IS NULL",
        now,
        now,
        id,
        teamId
      );
      await reconcileAgentRelationships(this.database, agent.resource_id);
      return revoked;
    });
    if (result.changes === 0) throw new NotFoundException("Agent not found");
    await this.audit.record({
      teamId,
      userId,
      action: "agent.revoked",
      subjectType: "agent",
      subjectId: id,
    });
  }

  async snapshots(
    userId: string,
    teamId: string,
    id: string,
    options: SnapshotListOptions
  ): Promise<HostSnapshotItem[]> {
    await this.access.require(userId, teamId, "viewer");
    const agent = await this.requireRow(teamId, id);
    if (agent.kind !== "desktop") {
      throw new BadRequestException("Mobile agents do not submit host snapshots");
    }
    const capabilities = JSON.parse(agent.capabilities_json) as AgentCapability[];
    if (!capabilities.includes("host")) return [];
    const after = options.after ? [options.after.observedAt, options.after.id] : [];
    const rows = await this.database.all<SnapshotRow>(
      `SELECT id, snapshot_json, observed_at FROM host_snapshots WHERE agent_id = ?
       ${options.after ? "AND (observed_at, id) < (?::timestamptz, ?)" : ""}
       ORDER BY observed_at DESC, id DESC LIMIT ?`,
      id,
      ...after,
      options.limit
    );
    return rows.map((row) => {
      const {
        snapshotId: _snapshotId,
        observedAt: _observedAt,
        ...snapshot
      } = JSON.parse(row.snapshot_json) as HostSnapshot;
      return {
        ...snapshot,
        id: row.id,
        observedAt: isoTimestamp(row.observed_at),
        uptimeSeconds: Math.floor(snapshot.uptimeSeconds),
      };
    });
  }

  async poll(agent: AuthenticatedAgent, limit = 25): Promise<AgentPollResponse> {
    if (agent.kind !== "desktop") {
      throw new ForbiddenException("Agent does not support active checks");
    }
    const now = new Date().toISOString();
    const rows = await this.database.all<TaskRow>(
      `SELECT at.*, c.encrypted_secret, c.enabled AS check_enabled, c.favicon_request_id
       FROM agent_tasks at
       JOIN checks c ON c.id = at.check_id
       WHERE at.agent_id = ? AND at.status IN ('pending', 'claimed')
       ORDER BY at.issued_at LIMIT ?`,
      agent.id,
      Math.min(Math.max(limit, 1), 100)
    );
    const tasks = rows.map((row) => {
      const task = JSON.parse(row.payload_json) as AgentTask;
      task.secret = row.encrypted_secret
        ? decryptConfiguration<string>(row.encrypted_secret)
        : null;
      return { row, task };
    });
    const supported = tasks.filter(
      ({ row, task }) => Boolean(row.check_enabled) && agent.capabilities.includes(task.type)
    );
    const expired = tasks.filter(
      ({ row, task }) => !row.check_enabled || !agent.capabilities.includes(task.type)
    );
    let assignedFaviconRequest = false;
    for (const { row, task } of supported) {
      const requestId = task.type === "http" ? row.favicon_request_id : null;
      task.faviconRequestId = !assignedFaviconRequest ? requestId : null;
      assignedFaviconRequest ||= requestId !== null;
    }
    if (expired.length > 0) {
      const ids = expired.map(() => "?").join(",");
      await this.database.run(
        `UPDATE agent_tasks SET status = 'expired' WHERE id IN (${ids})`,
        ...expired.map(({ row }) => row.id)
      );
    }
    if (supported.length > 0) {
      const ids = supported.map(() => "?").join(",");
      await this.database.run(
        `UPDATE agent_tasks SET status = 'claimed', claimed_at = COALESCE(claimed_at, ?)
         WHERE id IN (${ids})`,
        now,
        ...supported.map(({ row }) => row.id)
      );
    }
    await this.database.run(
      "UPDATE agents SET last_seen_at = ? WHERE id = ? AND revoked_at IS NULL",
      now,
      agent.id
    );
    const telemetry = await this.database.get<{ enabled: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM checks
         WHERE agent_id = ? AND enabled = 1 AND type = 'host'
       ) AS enabled`,
      agent.id
    );
    return {
      collectionIntervalSeconds: agent.collectionIntervalSeconds,
      collectHostTelemetry: Boolean(telemetry?.enabled),
      tasks: supported.map(({ task }) => task),
    };
  }

  async heartbeat(
    agent: AuthenticatedAgent,
    input: AgentHeartbeatReport
  ): Promise<AgentHeartbeatResponse> {
    if (agent.kind !== "desktop") {
      throw new ForbiddenException("Agent does not support desktop heartbeats");
    }
    const capabilities = [...new Set(input.capabilities)] as AgentCapability[];
    if (
      capabilities.some(
        (capability) => !agentCapabilitiesByKind.desktop.includes(capability as CheckType)
      )
    ) {
      throw new BadRequestException("Desktop agent capabilities are invalid");
    }
    const reportsHostTelemetry = input.snapshots.length > 0;
    const supportsHostTelemetry = capabilities.includes("host");
    if (reportsHostTelemetry && !supportsHostTelemetry) {
      throw new BadRequestException("Agent telemetry does not match its capabilities");
    }
    const receivedAt = new Date().toISOString();
    const snapshots = input.snapshots.map((snapshot) =>
      this.normalizeSnapshot(snapshot, receivedAt)
    );
    const latestSnapshot = snapshots.at(-1);
    let acceptedResults = 0;

    await this.database.transaction(async () => {
      await this.database.run(
        `UPDATE agents SET platform = COALESCE(?, platform), version = ?, capabilities_json = ?, last_seen_at = ?, updated_at = ?
         WHERE id = ? AND revoked_at IS NULL`,
        latestSnapshot?.platform.slice(0, 100) ?? null,
        input.agentVersion.trim().slice(0, 40),
        JSON.stringify(capabilities),
        receivedAt,
        receivedAt,
        agent.id
      );
      for (const snapshot of snapshots) {
        const inserted = await this.database.run(
          `INSERT INTO host_snapshots (id, agent_id, snapshot_json, observed_at, received_at)
           VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          snapshot.snapshotId,
          agent.id,
          JSON.stringify(snapshot),
          snapshot.observedAt,
          receivedAt
        );
        if (inserted.changes === 0) {
          const existing = await this.database.get<{ agent_id: string; snapshot_json: string }>(
            "SELECT agent_id, snapshot_json FROM host_snapshots WHERE id = ?",
            snapshot.snapshotId
          );
          if (
            !existing ||
            existing.agent_id !== agent.id ||
            !isDeepStrictEqual(JSON.parse(existing.snapshot_json), snapshot)
          ) {
            throw new BadRequestException("Snapshot ID has already been used");
          }
          continue;
        }
        await this.technologies.observeAgent(agent.id, snapshot.technologies, snapshot.observedAt);
      }
      for (const result of input.results) {
        if (await this.acceptResult(agent.id, result, receivedAt, capabilities)) {
          acceptedResults += 1;
        }
      }
    });

    return { acceptedAt: receivedAt, acceptedSnapshots: snapshots.length, acceptedResults };
  }

  private normalizeSnapshot(input: HostSnapshotReport, receivedAt: string): HostSnapshot {
    if (input.memoryUsedBytes > input.memoryTotalBytes) {
      throw new BadRequestException("Memory usage exceeds total capacity");
    }
    if (input.swapUsedBytes > input.swapTotalBytes) {
      throw new BadRequestException("Swap usage exceeds total capacity");
    }
    if (input.disks.some((disk) => disk.usedBytes > disk.totalBytes)) {
      throw new BadRequestException("Disk usage exceeds total capacity");
    }
    return {
      snapshotId: input.snapshotId,
      hostname: input.hostname,
      platform: input.platform,
      version: input.version,
      uptimeSeconds: input.uptimeSeconds,
      cpuPercent: input.cpuPercent,
      loadAverage: input.loadAverage,
      memoryUsedBytes: input.memoryUsedBytes,
      memoryTotalBytes: input.memoryTotalBytes,
      swapUsedBytes: input.swapUsedBytes,
      swapTotalBytes: input.swapTotalBytes,
      processCount: input.processCount,
      networkReceivedBytes: input.networkReceivedBytes,
      networkTransmittedBytes: input.networkTransmittedBytes,
      disks: input.disks.map((disk) => ({
        mount: disk.mount,
        usedBytes: disk.usedBytes,
        totalBytes: disk.totalBytes,
      })),
      technologies: input.technologies.map((technology) => ({
        name: technology.name,
        category: technology.category,
        version: technology.version ?? null,
      })),
      containerRuntime: input.containerRuntime
        ? {
            engineVersion: input.containerRuntime.engineVersion,
            containers: input.containerRuntime.containers.map((container) => ({
              id: container.id,
              name: container.name,
              image: container.image,
              state: container.state,
              health: container.health,
              restartCount: container.restartCount,
              cpuPercent: container.cpuPercent,
              memoryUsedBytes: container.memoryUsedBytes,
              memoryLimitBytes: container.memoryLimitBytes,
              networkReceivedBytes: container.networkReceivedBytes,
              networkTransmittedBytes: container.networkTransmittedBytes,
              blockReadBytes: container.blockReadBytes,
              blockWrittenBytes: container.blockWrittenBytes,
              composeProject: container.composeProject ?? null,
              composeService: container.composeService ?? null,
              ports: [...container.ports],
              startedAt: container.startedAt ?? null,
            })),
          }
        : null,
      observedAt: this.safeCollectedAt(input.observedAt, receivedAt),
    };
  }

  private async acceptResult(
    agentId: string,
    input: AgentTaskResultReport,
    receivedAt: string,
    capabilities: AgentCapability[]
  ): Promise<boolean> {
    const task = await this.database.get<
      TaskRow & { type: CheckType; resource_id: string; favicon_request_id: string | null }
    >(
      `SELECT at.*, c.type, c.resource_id, c.favicon_request_id
       FROM agent_tasks at JOIN checks c ON c.id = at.check_id
       WHERE at.id = ? AND at.agent_id = ? AND at.status IN ('pending', 'claimed')
       AND c.enabled = 1`,
      input.taskId,
      agentId
    );
    if (!task || !capabilities.includes(task.type)) return false;
    const checkedAt = this.safeObservedAt(input.checkedAt, receivedAt);
    await this.results.record(task.check_id, {
      status: input.status,
      latencyMs: input.latencyMs ?? null,
      statusCode: input.statusCode ?? null,
      message: input.message?.slice(0, 500) ?? null,
      metrics: this.cleanMetrics(input.metrics),
      checkedAt,
    });
    if (input.favicon && input.favicon.requestId === task.favicon_request_id) {
      this.validateFaviconResult(input.favicon);
      await this.images.acceptAgentFavicon(
        task.resource_id,
        task.check_id,
        input.favicon.requestId,
        input.favicon.status === "retrieved"
          ? Buffer.from(input.favicon.dataBase64!, "base64")
          : null
      );
    }
    await this.database.run(
      "UPDATE agent_tasks SET status = 'completed', completed_at = ? WHERE id = ?",
      receivedAt,
      task.id
    );
    return true;
  }

  private cleanMetrics(metrics: Record<string, number | string | boolean | null>) {
    return Object.fromEntries(
      Object.entries(metrics)
        .slice(0, 50)
        .map(([key, value]) => [
          key.slice(0, 80),
          typeof value === "string" ? value.slice(0, 500) : value,
        ])
    );
  }

  private validateFaviconResult(input: NonNullable<AgentTaskResultReport["favicon"]>): void {
    const retrieved = input.status === "retrieved";
    if (
      (retrieved && (!input.dataBase64 || input.message !== undefined)) ||
      (!retrieved && (!input.message || input.dataBase64 !== undefined))
    ) {
      throw new BadRequestException("Agent favicon result is invalid");
    }
  }

  private safeObservedAt(value: string, fallback: string): string {
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 10 * 60 * 1000)
      return fallback;
    return new Date(timestamp).toISOString();
  }

  private safeCollectedAt(value: string, fallback: string): string {
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp) || timestamp > Date.now() + 10 * 60 * 1000) return fallback;
    return new Date(timestamp).toISOString();
  }

  private async requireRow(teamId: string, id: string): Promise<AgentRow> {
    const row = await this.database.get<AgentRow>(
      `SELECT a.*, r.name AS resource_name FROM agents a
       JOIN resources r ON r.id = a.resource_id
       WHERE a.id = ? AND a.team_id = ? AND a.revoked_at IS NULL`,
      id,
      teamId
    );
    if (!row) throw new NotFoundException("Agent not found");
    return row;
  }

  private map(row: AgentRow, deviceStatus: MobileDeviceStatus | null): Agent {
    return {
      id: row.id,
      ...entityLinks("agent", row.id),
      title: row.resource_name,
      createdAt: isoTimestamp(row.created_at),
      updatedAt: isoTimestamp(row.updated_at),
      teamId: row.team_id,
      resourceId: row.resource_id,
      kind: row.kind,
      status: resolveAgentStatus({
        kind: row.kind,
        collectionIntervalSeconds: row.collection_interval_seconds,
        lastSeenAt: row.last_seen_at,
      }),
      platform: row.platform,
      version: row.version,
      lastSeenAt: isoTimestampOrNull(row.last_seen_at),
      collectionIntervalSeconds: row.collection_interval_seconds,
      capabilities: (JSON.parse(row.capabilities_json) as AgentCapability[]).map(snakeCase),
      deviceStatus: deviceStatus && apiDeviceStatus(deviceStatus),
    };
  }

  private collectionInterval(kind: AgentKind, requested?: number): number {
    const limits = kind === "mobile" ? mobileAgentCollectionInterval : agentCollectionInterval;
    const interval = requested ?? limits.defaultSeconds;
    if (interval < limits.minimumSeconds || interval > limits.maximumSeconds) {
      throw new BadRequestException(
        `Collection interval must be between ${limits.minimumSeconds} and ${limits.maximumSeconds} seconds`
      );
    }
    return interval;
  }

  private async insertDefaultDeviceAlerts(
    teamId: string,
    resourceId: string,
    userId: string,
    now: string
  ): Promise<void> {
    const existing = await this.database.get<{ id: string }>(
      "SELECT id FROM resource_alert_rules WHERE resource_id = ? LIMIT 1",
      resourceId
    );
    if (existing) return;
    for (const rule of defaultDeviceAlerts) {
      await this.database.run(
        `INSERT INTO resource_alert_rules
         (id, team_id, resource_id, name, metric, operator, threshold_json,
          recovery_threshold_json, required_samples, enabled, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, 2, TRUE, ?, ?, ?)`,
        randomUUID(),
        teamId,
        resourceId,
        rule.name,
        rule.metric,
        rule.operator,
        JSON.stringify(rule.threshold),
        JSON.stringify(rule.recoveryThreshold),
        userId,
        now,
        now
      );
    }
  }

  private defaultHostCheckConfig(platform: DesktopAgentPlatform): HostCheckConfig {
    return {
      cpuWarningPercent: 90,
      cpuCriticalPercent: 98,
      memoryWarningPercent: 90,
      memoryCriticalPercent: 98,
      ...(platform === "linux" ? { loadWarning: 4, loadCritical: 8 } : {}),
      swapWarningPercent: 90,
      swapCriticalPercent: 98,
      maintenance: { ...hostMaintenanceDefaults },
    };
  }

  private defaultDiskCheckConfig(platform: DesktopAgentPlatform): DiskCheckConfig {
    return {
      mount: platform === "windows" ? "C:" : "/",
      warningPercent: 85,
      criticalPercent: 95,
    };
  }
}

function apiDeviceStatus({ schemaVersion: _schemaVersion, ...status }: MobileDeviceStatus) {
  return {
    ...status,
    observedAt: isoTimestamp(status.observedAt),
    battery: {
      ...status.battery,
      health: status.battery.health === null ? null : snakeCase(status.battery.health),
    },
  };
}
