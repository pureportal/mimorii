import type { TeamRole } from "@mimorii/contracts";
import { entityLinks, isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type { Team } from "../contract/teams.js";

export interface TeamRow {
  id: string;
  name: string;
  role: TeamRole;
  logo_updated_at: string | null;
  logs_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export const TEAM_QUERY = `SELECT t.id, t.name, m.role, logo.updated_at AS logo_updated_at,
  COALESCE(logs.enabled, FALSE) AS logs_enabled, t.created_at, t.updated_at
  FROM teams t JOIN team_members m ON m.team_id = t.id
  LEFT JOIN team_logos logo ON logo.team_id = t.id
  LEFT JOIN team_log_settings logs ON logs.team_id = t.id`;

export function toApiTeam(team: TeamRow): Team {
  return {
    id: team.id,
    ...entityLinks("team", team.id),
    title: team.name,
    createdAt: isoTimestamp(team.created_at),
    updatedAt: isoTimestamp(team.updated_at),
    role: team.role,
    logoUpdatedAt: isoTimestampOrNull(team.logo_updated_at),
    logsEnabled: team.logs_enabled,
  };
}
