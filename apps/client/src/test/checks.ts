import type { Check } from "../api/client";

export function testCheck(id: string, title: string, fields: Partial<Check> = {}): Check {
  return {
    id,
    uri: `mimorii://check/${id}`,
    webUrl: `https://mimorii.test/open/check/${id}`,
    title,
    createdAt: "2026-08-20T08:00:00.000Z",
    updatedAt: "2026-08-20T08:00:00.000Z",
    resourceId: "resource-1",
    teamId: "team-1",
    type: "http",
    status: "up",
    enabled: true,
    intervalSeconds: 60,
    timeoutMs: 5_000,
    failureThreshold: 2,
    recoveryThreshold: 2,
    config: {
      target: { url: "https://example.com/health", method: "GET" },
      expectedStatuses: [200],
      followRedirects: true,
      validateTls: true,
    },
    execution: { kind: "direct" },
    secretConfigured: false,
    consecutiveFailures: 0,
    lastCheckedAt: "2026-08-24T08:00:00.000Z",
    nextCheckAt: "2026-08-24T08:01:00.000Z",
    lastLatencyMs: 42,
    lastMessage: null,
    lastStatusCode: null,
    agentOffline: false,
    latestMetrics: { responseBytes: 128 },
    passing24h: 100,
    passing30d: 99.9,
    ...fields,
  };
}

export function checksPath(resourceId?: string): string {
  const resource = resourceId ? `&resourceId=${resourceId}` : "";
  return `/checks?teamId=team-1&limit=100&responseFormat=detailed${resource}&cursor=`;
}

export function historyPath(checkId: string): string {
  return `/checks/${checkId}/history?limit=100&cursor=`;
}

export function page<TItem>(items: TItem[]) {
  return { items, nextCursor: null };
}
