import type { AnalyticsReport, ResourceSummary } from "@mimorii/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsPage } from "./analytics-page";
import type { Check } from "../api/client";
import { checksPath, page, testCheck } from "../test/checks";

const { apiMock, v1Mock, useAuthMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  v1Mock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock("../lib/api", async () => ({
  api: apiMock,
  ...(await import("../test/v1-api")).v1Api(v1Mock),
}));
vi.mock("../lib/auth", () => ({ useAuth: useAuthMock }));

const resources = [resource("resource-storefront", "Storefront"), resource("resource-api", "API")];
const checks = [
  check("check-storefront", "resource-storefront"),
  check("check-api", "resource-api"),
];
const report: AnalyticsReport = {
  from: "2026-08-01T00:00:00.000Z",
  to: "2026-08-28T23:59:59.999Z",
  totalResults: 24,
  availabilityPercent: 99.9,
  degradedPercent: 0.1,
  latencyP50Ms: 48,
  latencyP95Ms: 82,
  latencyP99Ms: 105,
  meanTimeToRecoverySeconds: null,
  meanTimeBetweenFailuresSeconds: null,
  incidentCount: 0,
  daily: [
    {
      date: "2026-08-28",
      up: 23,
      degraded: 1,
      down: 0,
      availabilityPercent: 100,
      averageLatencyMs: 52,
    },
  ],
};

describe("AnalyticsPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    v1Mock.mockReset();
    useAuthMock.mockReturnValue({ activeTeam: { id: "team-1" } });
    v1Mock.mockImplementation((method: string, path: string) => {
      if (path === checksPath()) return page(checks);
      throw new Error(`Unexpected API request: ${method} ${path}`);
    });
    apiMock.mockImplementation((path: string) => {
      if (path === "/teams/team-1/resources") return Promise.resolve(resources);
      if (path.startsWith("/teams/team-1/analytics/report?")) return Promise.resolve(report);
      return Promise.reject(new Error(`Unexpected API request: ${path}`));
    });
  });

  afterEach(cleanup);

  it("identifies checks by resource when the report spans all resources", async () => {
    renderPage();

    const checkSelect = await screen.findByRole("combobox", { name: "Check" });
    expect(
      within(checkSelect).getByRole("option", { name: "HTTP availability · Storefront" })
    ).toBeInTheDocument();
    expect(
      within(checkSelect).getByRole("option", { name: "HTTP availability · API" })
    ).toBeInTheDocument();

    fireEvent.change(checkSelect, { target: { value: "check-storefront" } });

    expect(await screen.findByRole("combobox", { name: "Resource" })).toHaveDisplayValue(
      "Storefront"
    );
    expect(await screen.findByRole("combobox", { name: "Check" })).toHaveDisplayValue(
      "HTTP availability"
    );
  });

  it("keeps the selected resource and its checks clear", async () => {
    renderPage();

    fireEvent.change(await screen.findByRole("combobox", { name: "Resource" }), {
      target: { value: "resource-api" },
    });

    expect(await screen.findByRole("combobox", { name: "Resource" })).toHaveDisplayValue("API");
    const checkSelect = await screen.findByRole("combobox", { name: "Check" });
    expect(checkSelect).toHaveDisplayValue("All checks");
    expect(
      within(checkSelect).getByRole("option", { name: "HTTP availability" })
    ).toBeInTheDocument();
    expect(
      within(checkSelect).queryByRole("option", { name: /Storefront/ })
    ).not.toBeInTheDocument();
  });
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AnalyticsPage />
    </QueryClientProvider>
  );
}

function resource(id: string, name: string): ResourceSummary {
  return {
    id,
    teamId: "team-1",
    name,
    kind: "service",
    app: null,
    description: null,
    tags: [],
    logQuery: null,
    problems: [],
    agent: null,
    status: "okay",
    checksPassing: 1,
    checksTotal: 1,
    lastCheckedAt: "2026-08-28T12:00:00.000Z",
    inMaintenance: false,
    imageUpdatedAt: null,
    createdAt: "2026-08-01T12:00:00.000Z",
  };
}

function check(id: string, resourceId: string): Check {
  return testCheck(id, "HTTP availability", { resourceId, latestMetrics: {} });
}
