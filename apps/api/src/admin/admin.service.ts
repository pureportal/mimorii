import { Injectable } from "@nestjs/common";
import type { PlatformStatistics } from "../contract/admin.js";
import { DatabaseService } from "../database/database.service.js";

interface StatisticsRow {
  total_users: number;
  enabled_users: number;
  disabled_users: number;
  global_administrators: number;
  signed_in_users_30d: number;
  teams: number;
  resources: number;
  checks: number;
  open_incidents: number;
}

@Injectable()
export class AdminService {
  constructor(private readonly database: DatabaseService) {}

  async statistics(): Promise<PlatformStatistics> {
    const signedInSince = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const row = (await this.database.get<StatisticsRow>(
      `SELECT
       (SELECT COUNT(*) FROM users) AS total_users,
       (SELECT COUNT(*) FROM users WHERE status = 'active') AS enabled_users,
       (SELECT COUNT(*) FROM users WHERE status != 'active') AS disabled_users,
       (SELECT COUNT(*) FROM users WHERE is_global_admin = TRUE AND status = 'active')
         AS global_administrators,
       (SELECT COUNT(DISTINCT s.user_id) FROM auth_sessions s JOIN users u ON u.id = s.user_id
         WHERE u.status = 'active' AND s.created_at >= ?) AS signed_in_users_30d,
       (SELECT COUNT(*) FROM teams) AS teams,
       (SELECT COUNT(*) FROM resources) AS resources,
       (SELECT COUNT(*) FROM checks) AS checks,
       (SELECT COUNT(*) FROM incidents WHERE status != 'resolved') AS open_incidents`,
      signedInSince
    ))!;
    const registrations = await this.database.all<{ date: string; count: number }>(
      `SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
       COUNT(*) AS count FROM users
       WHERE created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
       GROUP BY TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') ORDER BY date`
    );
    return {
      totalUsers: row.total_users,
      enabledUsers: row.enabled_users,
      disabledUsers: row.disabled_users,
      globalAdministrators: row.global_administrators,
      signedInUsers30d: row.signed_in_users_30d,
      teams: row.teams,
      resources: row.resources,
      checks: row.checks,
      openIncidents: row.open_incidents,
      registrations,
    };
  }
}
