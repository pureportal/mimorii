import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import type { MobileDeviceStatus, MobileDeviceStatusResponse } from "@mimorii/contracts";
import { isDeepStrictEqual } from "node:util";
import { DatabaseService } from "../database/database.service.js";
import { ResourceTelemetryService } from "../common/resource-telemetry.service.js";
import { ResourceAlertsService } from "../resource-alerts/resource-alerts.service.js";
import type { AuthenticatedAgent } from "./agent-auth.js";
import type { MobileDeviceStatusReport } from "./mobile-device-status.schema.js";

interface MobileDeviceStatusRow {
  agent_id: string;
  status_json: MobileDeviceStatus | string;
}

interface ExistingSubmissionRow extends MobileDeviceStatusRow {
  received_at: Date | string;
}

@Injectable()
export class MobileDeviceStatusService {
  constructor(
    private readonly database: DatabaseService,
    private readonly telemetry: ResourceTelemetryService,
    private readonly alerts: ResourceAlertsService
  ) {}

  async report(
    agent: AuthenticatedAgent,
    input: MobileDeviceStatusReport
  ): Promise<MobileDeviceStatusResponse> {
    if (agent.kind !== "mobile") {
      throw new ForbiddenException("Agent does not support mobile device status");
    }
    if (input.agentId !== agent.id) {
      throw new ForbiddenException("Agent identity does not match key");
    }
    this.validateTotals(input);
    const receivedAt = new Date().toISOString();
    const status = this.normalize(input);

    const submission = await this.database.transaction(async () => {
      const inserted = await this.database.run(
        `INSERT INTO mobile_device_statuses
         (id, agent_id, status_json, observed_at, received_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        input.submissionId,
        agent.id,
        JSON.stringify(status),
        status.observedAt,
        receivedAt
      );
      let submissionAcceptedAt = receivedAt;
      if (inserted.changes === 0) {
        const existing = await this.database.get<ExistingSubmissionRow>(
          `SELECT agent_id, status_json, received_at FROM mobile_device_statuses WHERE id = ?`,
          input.submissionId
        );
        if (
          !existing ||
          existing.agent_id !== agent.id ||
          !isDeepStrictEqual(this.parse(existing.status_json), status)
        ) {
          throw new BadRequestException("Submission ID has already been used");
        }
        submissionAcceptedAt = new Date(existing.received_at).toISOString();
      }
      const update = await this.database.run(
        `UPDATE agents SET platform = ?, version = ?, capabilities_json = ?,
         last_seen_at = ?, updated_at = ? WHERE id = ? AND revoked_at IS NULL`,
        `Android ${status.device.androidRelease}`.slice(0, 100),
        status.agent.appVersion.slice(0, 40),
        JSON.stringify(["device-status"]),
        receivedAt,
        receivedAt,
        agent.id
      );
      if (update.changes === 0) throw new ForbiddenException("Agent key was rejected");
      return { acceptedAt: submissionAcceptedAt, inserted: inserted.changes > 0 };
    });

    if (submission.inserted) {
      await this.alerts.evaluate(
        agent.teamId,
        agent.resourceId,
        this.telemetry.values(status),
        status.observedAt
      );
    }

    return {
      acceptedAt: submission.acceptedAt,
      collectionIntervalSeconds: agent.collectionIntervalSeconds,
    };
  }

  async latest(agentId: string): Promise<MobileDeviceStatus | null> {
    const row = await this.database.get<MobileDeviceStatusRow>(
      `SELECT agent_id, status_json FROM mobile_device_statuses
       WHERE agent_id = ? ORDER BY received_at DESC, id DESC LIMIT 1`,
      agentId
    );
    return row ? this.parse(row.status_json) : null;
  }

  async latestByAgentIds(agentIds: string[]): Promise<Map<string, MobileDeviceStatus>> {
    if (agentIds.length === 0) return new Map();
    const placeholders = agentIds.map(() => "?").join(",");
    const rows = await this.database.all<MobileDeviceStatusRow>(
      `SELECT DISTINCT ON (agent_id) agent_id, status_json
       FROM mobile_device_statuses WHERE agent_id IN (${placeholders})
       ORDER BY agent_id, received_at DESC, id DESC`,
      ...agentIds
    );
    return new Map(rows.map((row) => [row.agent_id, this.parse(row.status_json)]));
  }

  private validateTotals(input: MobileDeviceStatusReport): void {
    if (input.memory.availableBytes > input.memory.totalBytes) {
      throw new BadRequestException("Available memory exceeds total memory");
    }
    if (input.storage.availableBytes > input.storage.totalBytes) {
      throw new BadRequestException("Available storage exceeds total storage");
    }
    if (new Date(input.observedAt).getTime() > Date.now() + 10 * 60 * 1000) {
      throw new BadRequestException("Observed time is too far in the future");
    }
  }

  private normalize(input: MobileDeviceStatusReport): MobileDeviceStatus {
    return {
      schemaVersion: 1,
      observedAt: new Date(input.observedAt).toISOString(),
      device: {
        manufacturer: input.device.manufacturer,
        model: input.device.model,
        androidRelease: input.device.androidRelease,
        apiLevel: input.device.apiLevel,
        securityPatch: input.device.securityPatch ?? null,
      },
      agent: {
        appVersion: input.agent.appVersion,
        buildNumber: input.agent.buildNumber,
      },
      uptimeSeconds: input.uptimeSeconds,
      battery: {
        percent: input.battery.percent ?? null,
        charging: input.battery.charging ?? null,
        powerSource: input.battery.powerSource,
        health: input.battery.health ?? null,
        temperatureCelsius: input.battery.temperatureCelsius ?? null,
      },
      memory: {
        totalBytes: input.memory.totalBytes,
        availableBytes: input.memory.availableBytes,
        lowMemory: input.memory.lowMemory,
      },
      storage: {
        totalBytes: input.storage.totalBytes,
        availableBytes: input.storage.availableBytes,
      },
      connectivity: {
        connected: input.connectivity.connected,
        internetValidated: input.connectivity.internetValidated,
        metered: input.connectivity.metered,
        roaming: input.connectivity.roaming ?? null,
        vpn: input.connectivity.vpn,
        transport: input.connectivity.transport,
      },
      power: {
        batterySaver: input.power.batterySaver,
        deviceIdle: input.power.deviceIdle,
        backgroundRestricted: input.power.backgroundRestricted ?? null,
      },
      thermalStatus: input.thermalStatus ?? null,
    };
  }

  private parse(value: MobileDeviceStatus | string): MobileDeviceStatus {
    return typeof value === "string" ? (JSON.parse(value) as MobileDeviceStatus) : value;
  }
}
