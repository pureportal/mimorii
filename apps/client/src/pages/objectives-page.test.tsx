import type { ResourceSummary } from "@mimorii/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import type { Objective } from "../api/client";
import { checksPath, page } from "../test/checks";
import { ObjectivesPage } from "./objectives-page";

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

const FIRST_PAGE = "/objectives?teamId=team-1&limit=100&cursor=";

const resource: ResourceSummary = {
  id: "resource-1",
  teamId: "team-1",
  name: "Public API",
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
  lastCheckedAt: "2026-08-24T08:00:00.000Z",
  inMaintenance: false,
  imageUpdatedAt: null,
  createdAt: "2026-08-20T08:00:00.000Z",
};

const objective: Objective = {
  id: "objective-1",
  uri: "mimorii://objective/objective-1",
  webUrl: "https://mimorii.test/open/objective/objective-1",
  title: "API availability",
  createdAt: "2026-08-24T07:00:00.000Z",
  updatedAt: "2026-08-24T07:00:00.000Z",
  teamId: "team-1",
  resourceId: resource.id,
  resourceName: resource.name,
  checkId: null,
  checkName: null,
  targetPercent: 99.9,
  windowDays: 30,
  latencyTargetMs: null,
  availabilityPercent: 99.95,
  latencyP95Ms: 120,
  errorBudgetMinutes: 43.2,
  consumedBudgetMinutes: 21.6,
  remainingBudgetMinutes: 21.6,
  burnRate: 0.5,
  status: "met",
};

describe("ObjectivesPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    v1Mock.mockReset();
    useAuthMock.mockReturnValue({
      activeTeam: {
        id: "team-1",
        name: "Operations",
        role: "owner",
        logsEnabled: false,
        createdAt: "2026-08-20T08:00:00.000Z",
      },
    });
    apiMock.mockImplementation((path: string) => {
      if (path === "/teams/team-1/resources") return Promise.resolve([resource]);
      return Promise.reject(new Error(`Unexpected API request: ${path}`));
    });
  });

  afterEach(cleanup);

  it("updates a goal through the v1 API", async () => {
    let current = objective;
    v1Mock.mockImplementation((method: string, path: string, body: Partial<Objective>) => {
      if (method === "GET" && path === FIRST_PAGE) return { items: [current], nextCursor: null };
      if (path === checksPath()) return page([]);
      if (method === "PATCH" && path === "/objectives/objective-1") {
        current = { ...current, ...body };
        return current;
      }
      throw new Error(`Unexpected API request: ${method} ${path}`);
    });

    renderPage();

    expect(await screen.findByText("API availability")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Availability target"), {
      target: { value: "99.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save goal" }));

    expect(await screen.findByText("99.5%")).toBeInTheDocument();
    expect(v1Mock).toHaveBeenCalledWith("PATCH", "/objectives/objective-1", {
      title: "API availability",
      resourceId: "resource-1",
      checkId: null,
      targetPercent: 99.5,
      windowDays: 30,
      latencyTargetMs: null,
    });
  });
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <ObjectivesPage />
      </QueryClientProvider>
    </MemoryRouter>
  );
}
