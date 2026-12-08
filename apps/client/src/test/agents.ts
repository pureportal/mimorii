import type { Agent } from "../api/client";

export function testAgent(id: string, title: string, fields: Partial<Agent> = {}): Agent {
  return {
    id,
    uri: `mimorii://agent/${id}`,
    webUrl: `https://mimorii.test/open/agent/${id}`,
    title,
    createdAt: "2026-08-13T07:00:00.000Z",
    updatedAt: "2026-08-13T07:00:00.000Z",
    teamId: "team-1",
    resourceId: id,
    kind: "desktop",
    status: "online",
    platform: "Linux",
    version: "0.1.0",
    lastSeenAt: "2026-08-13T08:00:00.000Z",
    collectionIntervalSeconds: 30,
    capabilities: [],
    deviceStatus: null,
    ...fields,
  };
}

export const agentsPath = "/agents?teamId=team-1&limit=100&responseFormat=detailed&cursor=";
