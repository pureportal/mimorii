import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { TeamRole } from "@mimorii/contracts";
import { apiTokenTeamRoles } from "../auth/api-token-scope.js";
import type { MembershipRow } from "../common/rows.js";
import { lowerTeamRole, teamRoleAtLeast } from "../common/team-roles.js";
import { DatabaseService } from "../database/database.service.js";

const OWNED_TABLES = {
  incident: "incidents",
  maintenance_window: "maintenance_windows",
  objective: "service_level_objectives",
  check: "checks",
  heartbeat: "heartbeat_monitors",
  agent: "agents",
  resource: "resources",
  resource_alert: "resource_alert_rules",
  log_source: "log_sources",
  log_alert: "log_alert_rules",
  notification_channel: "notification_channels",
  notification_policy: "notification_policies",
  notification_delivery: "notification_deliveries",
  status_page: "status_pages",
  dashboard: "dashboards",
  traffic_site: "traffic_sites",
} as const;

export type OwnedEntity = keyof typeof OWNED_TABLES;

interface TeamMembershipRow {
  team_id: string | null;
  user_id: string | null;
  role: TeamRole | null;
  joined_at: string | null;
}

@Injectable()
export class TeamAccessService {
  constructor(private readonly database: DatabaseService) {}

  async require(
    userId: string,
    teamId: string,
    minimum: TeamRole = "viewer"
  ): Promise<MembershipRow> {
    const membership = await this.database.get<TeamMembershipRow>(
      `SELECT tm.team_id, tm.user_id, tm.role, tm.joined_at
       FROM teams t
       LEFT JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = ?
       WHERE t.id = ?`,
      userId,
      teamId
    );
    if (!membership) throw new NotFoundException("Team not found");
    const role = membership.role ? this.scopedRole(teamId, membership.role) : undefined;
    if (
      !membership.team_id ||
      !membership.user_id ||
      !role ||
      !membership.joined_at ||
      !teamRoleAtLeast(role, minimum)
    ) {
      throw new ForbiddenException("You do not have access to this team");
    }
    return {
      team_id: membership.team_id,
      user_id: membership.user_id,
      role,
      joined_at: membership.joined_at,
    };
  }

  async teamOf(entity: OwnedEntity, id: string, userId: string): Promise<string> {
    const row = await this.database.get<{ team_id: string }>(
      `SELECT owned.team_id FROM ${OWNED_TABLES[entity]} owned
       JOIN team_members tm ON tm.team_id = owned.team_id
       WHERE owned.id = ? AND tm.user_id = ? AND tm.joined_at IS NOT NULL`,
      id,
      userId
    );
    if (!row) throw new NotFoundException(`No ${entity.replaceAll("_", " ")} with this ID`);
    return row.team_id;
  }

  limitToApiTokenScope<TTeam extends { id: string; role: TeamRole }>(teams: TTeam[]): TTeam[] {
    return teams.flatMap((team) => {
      const role = this.scopedRole(team.id, team.role);
      return role ? [{ ...team, role }] : [];
    });
  }

  private scopedRole(teamId: string, role: TeamRole): TeamRole | undefined {
    const tokenRoles = apiTokenTeamRoles.getStore();
    if (!tokenRoles) return role;
    const tokenRole = tokenRoles.get(teamId);
    return tokenRole && lowerTeamRole(role, tokenRole);
  }
}
