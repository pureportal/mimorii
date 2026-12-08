import { Injectable } from "@nestjs/common";
import { BillingService } from "../billing/billing.service.js";
import { isoTimestamp } from "../common/entity-links.js";
import type { AuditEvent } from "../contract/reports.js";
import { DatabaseService } from "../database/database.service.js";
import { TeamAccessService } from "../teams/team-access.service.js";

interface AuditRow {
  id: string;
  action: string;
  subject_type: string;
  subject_id: string | null;
  metadata_json: string;
  created_at: string;
  actor_name: string | null;
}

@Injectable()
export class AuditEventsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly access: TeamAccessService,
    private readonly billing: BillingService
  ) {}

  async list(
    userId: string,
    teamId: string,
    options: { limit: number; after?: { createdAt: string; id: string } | null; action?: string }
  ): Promise<AuditEvent[]> {
    await this.access.require(userId, teamId, "admin");
    await this.billing.require("teams.multiple");
    const clauses = ["a.team_id = ?"];
    const parameters: Array<string | number> = [teamId];
    if (options.after) {
      clauses.push("(a.created_at, a.id) < (?, ?)");
      parameters.push(options.after.createdAt, options.after.id);
    }
    if (options.action) {
      clauses.push("a.action = ?");
      parameters.push(options.action);
    }
    const rows = await this.database.all<AuditRow>(
      `SELECT a.*, u.name AS actor_name FROM audit_events a LEFT JOIN users u ON u.id = a.user_id
       WHERE ${clauses.join(" AND ")} ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
      ...parameters,
      options.limit
    );
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      metadata: JSON.parse(row.metadata_json) as Record<string, unknown>,
      actorName: row.actor_name,
      createdAt: isoTimestamp(row.created_at),
    }));
  }
}
