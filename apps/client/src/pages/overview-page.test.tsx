import type { TeamOverview, TrafficSite } from "../api/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { OverviewPage } from "./overview-page";
import { resourcesPath, testResource } from "../test/resources";

const { apiMock, useAuthMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock("../lib/api", async () => ({
  api: apiMock,
  ...(await import("../test/v1-api")).v1Api((_method, path) => {
    if (path === "/incidents?teamId=team-1&status=active&limit=5") {
      return { items: [], nextCursor: null };
    }
    if (path === resourcesPath) return { items: [resource], nextCursor: null };
    if (path === "/teams/team-1/overview") return analytics;
    if (path.startsWith("/traffic-sites?teamId=team-1&limit=100")) {
      return { items: [site], nextCursor: null };
    }
    throw new Error(`Unexpected API request: ${path}`);
  }),
}));
vi.mock("../lib/auth", () => ({ useAuth: useAuthMock }));

const resource = testResource("resource-1", "Disk host", {
  kind: "host",
  app: null,
  description: null,
  tags: [],
  logQuery: null,
  problems: [],
  agent: null,
  status: "critical",
  checksPassing: 0,
  checksTotal: 1,
  lastCheckedAt: "2026-08-25T12:00:00.000Z",
  inMaintenance: false,
  imageUpdatedAt: null,
});

const analytics: TeamOverview = {
  resources: 1,
  checks: 1,
  heartbeats: 0,
  passing: 0,
  warning: 0,
  critical: 1,
  down: 0,
  pending: 0,
  paused: 0,
  uptime24h: 97,
  uptime30d: 99,
  averageLatencyMs: null,
  openIncidents: 0,
  activeMaintenance: 0,
  breachedObjectives: 0,
  statusTimeline: [],
  latencyTimeline: [],
};

const site: TrafficSite = {
  id: "site-1",
  uri: "mimorii://traffic_site/site-1",
  webUrl: "https://mimorii.test/open/traffic_site/site-1",
  title: "Marketing site",
  teamId: "team-1",
  resourceId: "resource-2",
  publicKey: "mim_site_key",
  domains: ["example.com"],
  heatmapsEnabled: true,
  lastEventAt: "2026-11-27T09:59:00.000Z",
  visitorsToday: 12,
  visitsToday: 1284,
  liveVisitors: 3,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

describe("OverviewPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    useAuthMock.mockReturnValue({ activeTeam: { id: "team-1", name: "Team" } });
    apiMock.mockImplementation((path: string) =>
      Promise.reject(new Error(`Unexpected API request: ${path}`))
    );
  });

  afterEach(cleanup);

  it("shows critical resource health in the current-state overview", async () => {
    renderPage();

    const row = (await screen.findByText("Disk host")).closest("a");
    expect(row).toHaveTextContent("critical");
    expect(row).not.toHaveTextContent("down");
    expect(screen.getByText("Passing monitors")).toBeInTheDocument();
    expect(screen.getByText("0 / 1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 monitor needs attention" })).toBeInTheDocument();
  });

  it("summarizes today's website traffic", async () => {
    renderPage();

    const row = (await screen.findByText("Marketing site")).closest("a");
    expect(row).toHaveAttribute("href", "/app/insights/traffic/site-1");
    expect(row).toHaveTextContent("3 live");
    expect(row).toHaveTextContent("1,284");
  });
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <OverviewPage />
      </QueryClientProvider>
    </MemoryRouter>
  );
}
