import type { Resource } from "../api/client";

export function testResource(id: string, title: string, fields: Partial<Resource> = {}): Resource {
  return {
    id,
    uri: `mimorii://resource/${id}`,
    webUrl: `https://mimorii.test/open/resource/${id}`,
    title,
    createdAt: "2026-08-20T08:00:00.000Z",
    updatedAt: "2026-08-20T08:00:00.000Z",
    teamId: "team-1",
    kind: "service",
    app: null,
    description: null,
    tags: [],
    logQuery: null,
    agent: null,
    status: "up",
    problems: [],
    checksPassing: 0,
    checksTotal: 0,
    lastCheckedAt: null,
    inMaintenance: false,
    imageUpdatedAt: null,
    ...fields,
  };
}

export const resourcesPath = "/resources?teamId=team-1&limit=100&responseFormat=detailed&cursor=";
