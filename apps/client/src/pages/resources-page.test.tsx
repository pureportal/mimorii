import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ResourcesPage } from "./resources-page";
import { page } from "../test/checks";
import { resourcesPath, testResource } from "../test/resources";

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

describe("ResourcesPage add dialog", () => {
  beforeEach(() => {
    apiMock.mockReset();
    useAuthMock.mockReturnValue({ activeTeam: { id: "team-1" } });
    apiMock.mockImplementation((path: string) => {
      if (path === "/teams/team-1/agents") return Promise.resolve([]);
      return Promise.reject(new Error(`Unexpected API request: ${path}`));
    });
    showResources([]);
  });

  afterEach(cleanup);

  it("only shows Advanced when the selected resource type has options", async () => {
    renderPage();

    await screen.findByText("No resources yet");
    expect(screen.getByText("Advanced")).toBeInTheDocument();
    expect(screen.getByLabelText("Expected status")).toBeInTheDocument();
    expect(screen.getByLabelText("Interval · seconds")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Service" }));

    expect(screen.queryByText("Advanced")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Interval · seconds")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Port" }));

    expect(screen.getByText("Advanced")).toBeInTheDocument();
    expect(screen.getByLabelText("Interval · seconds")).toBeInTheDocument();
    expect(screen.getByLabelText("Timeout · ms")).toBeInTheDocument();
    expect(screen.queryByLabelText("Expected status")).not.toBeInTheDocument();
  });

  it("shows a critical resource as critical instead of down", async () => {
    showResources([
      testResource("resource-1", "Disk host", {
        kind: "host",
        status: "critical",
        checksTotal: 1,
        lastCheckedAt: "2026-08-25T12:00:00.000Z",
      }),
    ]);

    renderPage("/");

    const card = (await screen.findByText("Disk host")).closest("a");
    expect(card).toHaveTextContent("critical");
    expect(card).not.toHaveTextContent("down");
    expect(card).toHaveTextContent("Passing checks");
    expect(card).toHaveTextContent("0 / 1");
  });

  it("filters resources by kind and state and can reset the filters", async () => {
    showResources([
      testResource("host-1", "Database host", { kind: "host", status: "down", checksTotal: 1 }),
      testResource("service-1", "Public API", { checksPassing: 1, checksTotal: 1 }),
    ]);

    renderPage("/");
    await screen.findByText("Database host");

    const states = screen.getByRole("group", { name: "Resource state" });
    expect(within(states).getByRole("button", { name: "All 2" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(within(states).getByRole("button", { name: "Down 1" }));
    expect(screen.getByText("Database host")).toBeInTheDocument();
    expect(screen.queryByText("Public API")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Resource kind"), { target: { value: "service" } });
    expect(screen.getByText("No matching resources")).toBeInTheDocument();
    expect(within(states).getByRole("button", { name: "Up 1" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Database host")).toBeInTheDocument();
    expect(screen.getByText("Public API")).toBeInTheDocument();
  });
});

function renderPage(initialEntry = "/?new=1") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={queryClient}>
        <ResourcesPage />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

function showResources(resources: ReturnType<typeof testResource>[]) {
  v1Mock.mockImplementation((method: string, path: string) => {
    if (path === resourcesPath) return page(resources);
    throw new Error(`Unexpected API request: ${method} ${path}`);
  });
}
