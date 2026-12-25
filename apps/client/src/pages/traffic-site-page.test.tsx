import type { TrafficReport, TrafficSite, TrafficTotals } from "../api/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrafficSitePage } from "./traffic-site-page";

const { apiMock, useAuthMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock("../lib/api", () => ({
  api: apiMock,
  jsonBody: (value: unknown) => JSON.stringify(value),
  getServerUrl: () => "https://monitor.example.com/api",
}));
vi.mock("../lib/auth", () => ({ useAuth: useAuthMock }));

const site: TrafficSite = {
  id: "site-1",
  uri: "mimorii://traffic_site/site-1",
  webUrl: "https://mimorii.test/open/traffic_site/site-1",
  title: "Marketing site",
  teamId: "team-1",
  resourceId: "resource-1",
  publicKey: "mim_site_key",
  domains: ["example.com"],
  heatmapsEnabled: true,
  lastEventAt: "2026-11-27T09:59:00.000Z",
  visitorsToday: 12,
  visitsToday: null,
  liveVisitors: 2,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

const totals: TrafficTotals = {
  visitors: 1284,
  returningVisitors: 310,
  pageviews: 3021,
  sessions: 1500,
  bounceRate: 41,
  averageEngagementMs: 42_000,
};

const report: TrafficReport = {
  from: "2026-11-20T00:00:00.000Z",
  to: "2026-11-27T10:00:00.000Z",
  granularity: "day",
  pageLoads: null,
  totals,
  previousTotals: { ...totals, visitors: 1000 },
  series: [{ bucket: "2026-11-26T00:00:00.000Z", visitors: 200, pageviews: 450 }],
  pages: [
    {
      path: "/pricing",
      visitors: 400,
      pageviews: 900,
      averageEngagementMs: 30_000,
      averageScrollDepth: 70,
    },
  ],
  entryPages: [],
  referrers: [{ value: "news.ycombinator.com", visitors: 300, pageviews: 600 }],
  campaigns: [],
  countries: [{ value: "DE", visitors: 500, pageviews: 1200 }],
  devices: [],
  browsers: [],
  operatingSystems: [],
  languages: [],
  events: [],
  vitals: [],
  errors: [],
};

let currentReport = report;

describe("TrafficSitePage", () => {
  beforeEach(() => {
    currentReport = report;
    apiMock.mockReset();
    useAuthMock.mockReturnValue({ activeTeam: { id: "team-1", role: "owner" } });
    apiMock.mockImplementation((path: string) => {
      if (path === "/v1/traffic-sites/site-1") return Promise.resolve(site);
      if (path.startsWith("/v1/traffic-sites/site-1/report?")) {
        return Promise.resolve(currentReport);
      }
      if (path === "/v1/traffic-sites/site-1/live") {
        return Promise.resolve({ visitors: 2, pages: [] });
      }
      return Promise.reject(new Error(`Unexpected API request: ${path}`));
    });
  });

  afterEach(cleanup);

  it("shows totals with trends, breakdowns, and the tracking snippet", async () => {
    renderPage();

    expect(await screen.findByText("1,284")).toBeInTheDocument();
    expect(screen.getByText("2 online")).toBeInTheDocument();
    expect(screen.getByLabelText("Up 28% from previous period")).toBeInTheDocument();
    expect(screen.getByText("/pricing")).toBeInTheDocument();
    expect(screen.getByText("news.ycombinator.com")).toBeInTheDocument();
    expect(screen.getByText(/Germany/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Setup" }));

    const snippet = await screen.findByText(/data-site="mim_site_key"/);
    expect(snippet.textContent).toContain("https://monitor.example.com/api/traffic/script.js");
    expect(snippet.textContent).toContain('data-consent="ask" data-name="Marketing site"');
    expect(
      screen.getByText(
        /proxy_pass https:\/\/monitor\.example\.com\/api\/traffic\/count\/mim_site_key;/
      )
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Consent"), { target: { value: "banner" } });

    expect(screen.getByText(/data-site="mim_site_key"/).textContent).toContain(
      'data-site="mim_site_key" data-consent>'
    );
    expect(screen.getByText(/mimorii\.consent\(true\)/)).toBeInTheDocument();
  });

  it("shows every page load first and the measured visitors on request", async () => {
    const counts = { visits: 4000, pageviews: 9000 };
    currentReport = {
      ...report,
      pageLoads: {
        totals: counts,
        previousTotals: { visits: 2000, pageviews: 9000 },
        series: [{ bucket: "2026-11-26T00:00:00.000Z", visits: 600, pageviews: 1300 }],
        pages: [{ value: "/docs", visits: 100, pageviews: 2500 }],
        entryPages: [],
        referrers: [{ value: "Direct", visits: 3000, pageviews: 3000 }],
        campaigns: [],
        countries: [],
        devices: [],
        browsers: [],
        operatingSystems: [],
        languages: [],
      },
    };
    renderPage();

    expect(await screen.findByText("4,000")).toBeInTheDocument();
    expect(screen.getByText("37.5%")).toBeInTheDocument();
    expect(screen.getByText("/docs")).toBeInTheDocument();
    expect(screen.queryByText("1,284")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "With consent" }));

    expect(screen.getByText("1,284")).toBeInTheDocument();
    expect(screen.getByText("Returning visitors")).toBeInTheDocument();
    expect(screen.queryByText("/docs")).not.toBeInTheDocument();
  });
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={["/app/insights/traffic/site-1"]}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/app/insights/traffic/:id" element={<TrafficSitePage />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>
  );
}
