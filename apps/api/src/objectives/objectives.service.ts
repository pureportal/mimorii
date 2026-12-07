import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import { appRoutes, type CheckType } from "@mimorii/contracts";
import { randomUUID } from "node:crypto";
import { BillingService } from "../billing/billing.service.js";
import type * as z from "zod";
import { AuditService } from "../common/audit.service.js";
import { entityLinks, isoTimestamp } from "../common/entity-links.js";
import { isHealthCheckType } from "../common/health-status.js";
import { MONITOR_OBSERVATIONS_CTE } from "../common/monitor-observations.js";
import type { ObjectiveChanges, ObjectiveFields, objective } from "../contract/objectives.js";
import { DatabaseService } from "../database/database.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { TeamAccessService } from "../teams/team-access.service.js";

interface ObjectiveRow {
  id: string;
  team_id: string;
  resource_id: string | null;
  check_id: string | null;
  name: string;
  target_percent: number;
  window_days: 7 | 30 | 90;
  latency_target_ms: number | null;
  breach_state: Objective["status"];
  created_at: string;
  updated_at: string;
  resource_name: string | null;
  check_name: string | null;
}

interface ObjectiveStatistics {
  observation_total: number;
  availability: number | null;
  latency_p95: number | null;
}

interface ObjectiveSummaryRow extends ObjectiveRow, ObjectiveStatistics {}

export type Objective = z.infer<typeof objective>;

export interface ObjectiveListOptions {
  limit: number;
  after?: { title: string; id: string } | null;
}

@Injectable()
export class ObjectivesService {
  private evaluating = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly access: TeamAccessService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly billing: BillingService
  ) {}

  async list(userId: string, teamId: string, options: ObjectiveListOptions): Promise<Objective[]> {
    await this.access.require(userId, teamId, "viewer");
    const rows = await this.rowsWithStatistics(teamId, new Date().toISOString(), options);
    return rows.map((row) => this.summary(row, row));
  }

  async create(userId: string, teamId: string, input: ObjectiveFields): Promise<Objective> {
    await this.access.require(userId, teamId, "admin");
    await this.billing.require("slo");
    const scope = await this.validateScope(teamId, input.resourceId ?? null, input.checkId ?? null);
    const id = randomUUID();
    const now = new Date().toISOString();
    await this.database.run(
      `INSERT INTO service_level_objectives
       (id, team_id, resource_id, check_id, name, target_percent, window_days,
        latency_target_ms, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      teamId,
      scope.resourceId,
      scope.checkId,
      input.title.trim(),
      input.targetPercent,
      input.windowDays,
      input.latencyTargetMs ?? null,
      userId,
      now,
      now
    );
    await this.audit.record({
      teamId,
      userId,
      action: "objective.created",
      subjectType: "objective",
      subjectId: id,
    });
    return this.calculate(await this.requireRow(teamId, id));
  }

  async update(
    userId: string,
    teamId: string,
    id: string,
    input: ObjectiveChanges
  ): Promise<Objective> {
    await this.access.require(userId, teamId, "admin");
    const current = await this.requireRow(teamId, id);
    const scope = await this.validateScope(
      teamId,
      input.resourceId === undefined ? current.resource_id : input.resourceId,
      input.checkId === undefined ? current.check_id : input.checkId
    );
    await this.database.run(
      `UPDATE service_level_objectives SET resource_id = ?, check_id = ?, name = ?,
       target_percent = ?, window_days = ?, latency_target_ms = ?, updated_at = ?
       WHERE id = ? AND team_id = ?`,
      scope.resourceId,
      scope.checkId,
      input.title?.trim() ?? current.name,
      input.targetPercent ?? current.target_percent,
      input.windowDays ?? current.window_days,
      input.latencyTargetMs === undefined ? current.latency_target_ms : input.latencyTargetMs,
      new Date().toISOString(),
      id,
      teamId
    );
    await this.audit.record({
      teamId,
      userId,
      action: "objective.updated",
      subjectType: "objective",
      subjectId: id,
    });
    return this.calculate(await this.requireRow(teamId, id));
  }

  async remove(userId: string, teamId: string, id: string): Promise<void> {
    await this.access.require(userId, teamId, "admin");
    const result = await this.database.run(
      "DELETE FROM service_level_objectives WHERE id = ? AND team_id = ?",
      id,
      teamId
    );
    if (result.changes === 0) throw new NotFoundException("Objective not found");
    await this.audit.record({
      teamId,
      userId,
      action: "objective.deleted",
      subjectType: "objective",
      subjectId: id,
    });
  }

  @Interval(60_000)
  async evaluate(): Promise<void> {
    if (process.env.MIMORII_SCHEDULER_ENABLED === "false" || this.evaluating) return;
    this.evaluating = true;
    try {
      const rows = await this.rows("1 = 1");
      for (const row of rows) {
        await this.evaluateRow(row.id);
      }
    } finally {
      this.evaluating = false;
    }
  }

  private async evaluateRow(id: string): Promise<void> {
    await this.database.transaction(async () => {
      const row = await this.database.get<ObjectiveRow>(
        `SELECT slo.*, r.name AS resource_name, c.name AS check_name
         FROM service_level_objectives slo
         LEFT JOIN resources r ON r.id = slo.resource_id
         LEFT JOIN checks c ON c.id = slo.check_id
         WHERE slo.id = ? FOR UPDATE OF slo`,
        id
      );
      if (!row) return;
      const objective = await this.calculate(row);
      const evaluatedAt = new Date().toISOString();
      if (objective.status === "breached" && row.breach_state !== "breached") {
        await this.notifications.enqueue(row.team_id, "slo.breached", {
          source: "objective",
          severity: "warning",
          objectiveId: row.id,
          title: `${row.name} breached`,
          message: `${objective.availabilityPercent?.toFixed(3) ?? "No"}% availability`,
          resourceIds: row.resource_id ? [row.resource_id] : [],
          resourceId: row.resource_id,
          dedupeKey: `objective:${row.id}`,
          path: appRoutes.serviceGoals,
          occurredAt: evaluatedAt,
        });
      }
      await this.database.run(
        `UPDATE service_level_objectives SET breach_state = ?, last_evaluated_at = ? WHERE id = ?`,
        objective.status,
        evaluatedAt,
        row.id
      );
    });
  }

  private async validateScope(teamId: string, resourceId: string | null, checkId: string | null) {
    if (!resourceId && !checkId) throw new BadRequestException("Select a resource or check");
    if (checkId) {
      const check = await this.database.get<{ resource_id: string; type: CheckType }>(
        "SELECT resource_id, type FROM checks WHERE id = ? AND team_id = ?",
        checkId,
        teamId
      );
      if (!check) throw new BadRequestException("Check is unavailable");
      if (isHealthCheckType(check.type)) {
        throw new BadRequestException("Availability goals require an availability check");
      }
      if (resourceId && resourceId !== check.resource_id) {
        throw new BadRequestException("Check does not belong to the selected resource");
      }
      return { resourceId: resourceId ?? check.resource_id, checkId };
    }
    if (
      !(await this.database.get(
        "SELECT id FROM resources WHERE id = ? AND team_id = ?",
        resourceId,
        teamId
      ))
    ) {
      throw new BadRequestException("Resource is unavailable");
    }
    return { resourceId, checkId: null };
  }

  private rows(where: string, ...parameters: string[]): Promise<ObjectiveRow[]> {
    return this.database.all<ObjectiveRow>(
      `SELECT slo.*, r.name AS resource_name, c.name AS check_name
       FROM service_level_objectives slo
       LEFT JOIN resources r ON r.id = slo.resource_id
       LEFT JOIN checks c ON c.id = slo.check_id
       WHERE ${where} ORDER BY LOWER(slo.name)`,
      ...parameters
    );
  }

  private async requireRow(teamId: string, id: string): Promise<ObjectiveRow> {
    const row = await this.database.get<ObjectiveRow>(
      `SELECT slo.*, r.name AS resource_name, c.name AS check_name
       FROM service_level_objectives slo
       LEFT JOIN resources r ON r.id = slo.resource_id
       LEFT JOIN checks c ON c.id = slo.check_id
       WHERE slo.team_id = ? AND slo.id = ?`,
      teamId,
      id
    );
    if (!row) throw new NotFoundException("Objective not found");
    return row;
  }

  private async calculate(row: ObjectiveRow): Promise<Objective> {
    const from = new Date(Date.now() - row.window_days * 86_400_000).toISOString();
    const scope = row.check_id ? "o.check_id = ?" : "o.resource_id = ?";
    const scopeId = row.check_id ?? row.resource_id!;
    const statistics = (await this.database.get<ObjectiveStatistics>(
      `${MONITOR_OBSERVATIONS_CTE} SELECT COUNT(*) AS observation_total,
       AVG(CASE WHEN o.status = 'down' THEN 0.0 ELSE 100.0 END) AS availability,
       PERCENTILE_DISC(0.95) WITHIN GROUP (ORDER BY o.latency_ms)
         FILTER (WHERE o.latency_ms IS NOT NULL AND o.status != 'down') AS latency_p95
       FROM observations o WHERE ${scope} AND o.category = 'availability' AND o.observed_at >= ?`,
      scopeId,
      from
    ))!;
    return this.summary(row, statistics);
  }

  private rowsWithStatistics(
    teamId: string,
    evaluatedAt: string,
    { limit, after }: ObjectiveListOptions
  ): Promise<ObjectiveSummaryRow[]> {
    const cursor = after ? "AND (LOWER(slo.name), slo.id) > (LOWER(?), ?)" : "";
    return this.database.all<ObjectiveSummaryRow>(
      `${MONITOR_OBSERVATIONS_CTE} SELECT slo.*, r.name AS resource_name, c.name AS check_name,
       COUNT(o.observed_at) AS observation_total,
       AVG(CASE WHEN o.status = 'down' THEN 0.0 ELSE 100.0 END)
         FILTER (WHERE o.observed_at IS NOT NULL) AS availability,
       PERCENTILE_DISC(0.95) WITHIN GROUP (ORDER BY o.latency_ms)
         FILTER (WHERE o.latency_ms IS NOT NULL AND o.status != 'down') AS latency_p95
       FROM service_level_objectives slo
       LEFT JOIN resources r ON r.id = slo.resource_id
       LEFT JOIN checks c ON c.id = slo.check_id
       LEFT JOIN observations o ON o.team_id = slo.team_id
         AND o.category = 'availability'
         AND o.observed_at >= ?::timestamptz - slo.window_days * INTERVAL '1 day'
         AND ((slo.check_id IS NOT NULL AND o.check_id = slo.check_id)
           OR (slo.check_id IS NULL AND o.resource_id = slo.resource_id))
       WHERE slo.team_id = ? ${cursor}
       GROUP BY slo.id, r.name, c.name
       ORDER BY LOWER(slo.name), slo.id
       LIMIT ?`,
      evaluatedAt,
      teamId,
      ...(after ? [after.title, after.id] : []),
      limit
    );
  }

  private summary(row: ObjectiveRow, statistics: ObjectiveStatistics): Objective {
    const latencyP95 = statistics.latency_p95;
    const windowMinutes = row.window_days * 24 * 60;
    const errorBudgetMinutes = windowMinutes * (1 - row.target_percent / 100);
    const availabilityPercent = statistics.availability;
    const consumedBudgetMinutes =
      availabilityPercent === null ? 0 : windowMinutes * (1 - availabilityPercent / 100);
    const remainingBudgetMinutes = errorBudgetMinutes - consumedBudgetMinutes;
    const burnRate = errorBudgetMinutes > 0 ? consumedBudgetMinutes / errorBudgetMinutes : 0;
    const latencyBreached =
      row.latency_target_ms !== null && latencyP95 !== null && latencyP95 > row.latency_target_ms;
    const status =
      statistics.observation_total === 0
        ? "no_data"
        : remainingBudgetMinutes < 0 || latencyBreached
          ? "breached"
          : burnRate >= 0.8
            ? "at_risk"
            : "met";
    return {
      id: row.id,
      ...entityLinks("objective", row.id),
      title: row.name,
      createdAt: isoTimestamp(row.created_at),
      updatedAt: isoTimestamp(row.updated_at),
      teamId: row.team_id,
      resourceId: row.resource_id,
      resourceName: row.resource_name,
      checkId: row.check_id,
      checkName: row.check_name,
      targetPercent: row.target_percent,
      windowDays: row.window_days,
      latencyTargetMs: row.latency_target_ms,
      availabilityPercent,
      latencyP95Ms: latencyP95,
      errorBudgetMinutes,
      consumedBudgetMinutes,
      remainingBudgetMinutes,
      burnRate,
      status,
    };
  }
}
