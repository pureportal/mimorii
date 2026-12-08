import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { agentsPath } from "../test/agents";
import { checksPath, page } from "../test/checks";
import { ResourceDetailPage } from "./resource-detail-page";
import { testResource } from "../test/resources";

const { apiMock, v1Mock, useAuthMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  v1Mock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock("../lib/api", async () => ({
  api: apiMock,
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
  ...(await import("../test/v1-api")).v1Api(v1Mock),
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

describe("ResourceDetailPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    v1Mock.mockReset();
    useAuthMock.mockReturnValue({ activeTeam: { id: "team-1" } });
    v1Mock.mockImplementation((method: string, path: string) => {
      if (path === checksPath("resource-1")) return page([]);
      if (path === "/resources/resource-1") return resource;
      if (path === agentsPath) return page([]);
      if (
        path ===
        "/heartbeats?teamId=team-1&limit=100&responseFormat=detailed&resourceId=resource-1&cursor="
      )
        return page([]);
      throw new Error(`Unexpected API request: ${method} ${path}`);
    });
    apiMock.mockImplementation((path: string) => {
      if (path === "/teams/team-1/traffic/sites") return Promise.resolve([]);
      return Promise.reject(new Error(`Unexpected API request: ${path}`));
    });
  });

  afterEach(cleanup);

  it("shows critical resource health in the detail header", async () => {
    renderPage();

    const heading = (await screen.findByText("Disk host")).parentElement;
    expect(heading).toHaveTextContent("critical");
    expect(heading).not.toHaveTextContent("down");
  });
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={["/app/monitoring/resources/resource-1"]}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/app/monitoring/resources/:id" element={<ResourceDetailPage />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>
  );
}
