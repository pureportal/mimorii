import type { Team } from "../api/client";

export function testTeam(id: string, title: string, role: Team["role"] = "owner"): Team {
  return {
    id,
    uri: `mimorii://team/${id}`,
    webUrl: `https://mimorii.test/open/team/${id}`,
    title,
    role,
    logoUpdatedAt: null,
    logsEnabled: false,
    createdAt: "2026-08-14T08:00:00.000Z",
    updatedAt: "2026-08-14T08:00:00.000Z",
  };
}
