import type { ResourceSummary } from "@mimorii/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import type { Incident, MaintenanceWindow } from "../api/client";
import { OperationsPage } from "./operations-page";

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

const INCIDENTS = "/incidents?teamId=team-1&limit=100&responseFormat=detailed";
const FIRST_PAGE = `${INCIDENTS}&cursor=`;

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

const incident: Incident = {
  id: "incident-1",
  uri: "mimorii://incident/incident-1",
  webUrl: "https://mimorii.test/open/incident/incident-1",
  createdAt: "2026-08-24T08:00:00.000Z",
  updatedAt: "2026-08-24T08:00:00.000Z",
  teamId: "team-1",
  source: "manual",
  checkId: null,
  checkName: null,
  heartbeatId: null,
  logAlertRuleId: null,
  logAlertRuleName: null,
  title: "Elevated API errors",
  impact: "major",
  status: "investigating",
  startedAt: "2026-08-24T08:00:00.000Z",
  acknowledgedAt: null,
  acknowledgedByName: null,
  resolvedAt: null,
  durationSeconds: 300,
  resources: [{ id: resource.id, name: resource.name }],
  updates: [
    {
      id: "update-1",
      status: "investigating",
      message: "The team is investigating.",
      createdByName: "Operator",
      createdAt: "2026-08-24T08:00:00.000Z",
    },
  ],
  notes: [],
};

const MAINTENANCE_PAGE = "/maintenance-windows?teamId=team-1&limit=100&cursor=";

const maintenanceWindow: MaintenanceWindow = {
  id: "maintenance-1",
  uri: "mimorii://maintenance_window/maintenance-1",
  webUrl: "https://mimorii.test/open/maintenance_window/maintenance-1",
  title: "Database upgrade",
  createdAt: "2026-08-24T07:00:00.000Z",
  updatedAt: "2026-08-24T07:00:00.000Z",
  teamId: "team-1",
  startsAt: "2026-08-24T09:00:00.000Z",
  endsAt: "2026-08-24T10:00:00.000Z",
  recurrence: "none",
  recurrenceUntil: null,
  status: "scheduled",
  nextStartsAt: "2026-08-24T09:00:00.000Z",
  nextEndsAt: "2026-08-24T10:00:00.000Z",
  suppressNotifications: true,
  resources: [{ id: resource.id, name: resource.name }],
};

function page<TItem>(items: TItem[], nextCursor: string | null = null) {
  return { items, nextCursor };
}

describe("OperationsPage incident updates", () => {
  let currentIncident: Incident;

  beforeEach(() => {
    currentIncident = incident;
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
    v1Mock.mockImplementation(
      (method: string, path: string, body?: { status: Incident["status"]; message: string }) => {
        if (method === "GET" && path === MAINTENANCE_PAGE) return page([]);
        if (method === "GET" && path === FIRST_PAGE) return page([currentIncident]);
        if (method === "POST" && path === "/incidents/incident-1/updates" && body) {
          currentIncident = {
            ...currentIncident,
            status: body.status,
            updates: [
              {
                id: "update-2",
                status: body.status,
                message: body.message,
                createdByName: "Operator",
                createdAt: "2026-08-24T08:05:00.000Z",
              },
              ...currentIncident.updates,
            ],
          };
          return currentIncident;
        }
        throw new Error(`Unexpected API request: ${method} ${path}`);
      }
    );
  });

  afterEach(cleanup);

  it.each([
    { status: "monitoring" as const, message: "" },
    { status: "identified" as const, message: "The affected dependency was identified." },
  ])("publishes a $status update with message '$message'", async ({ status, message }) => {
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Update" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
      target: { value: status },
    });
    const update = screen.getByRole("textbox", { name: "Update" });
    expect(update).not.toBeRequired();
    fireEvent.change(update, { target: { value: message } });
    fireEvent.click(screen.getByRole("button", { name: "Publish update" }));

    await waitFor(() =>
      expect(v1Mock).toHaveBeenCalledWith("POST", "/incidents/incident-1/updates", {
        status,
        message,
      })
    );
    await waitFor(() => expect(screen.getByText(status)).toBeInTheDocument());
    if (message) expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("acknowledges an open incident and shows the responder", async () => {
    const acknowledged = {
      ...incident,
      acknowledgedAt: "2026-08-24T08:02:00.000Z",
      acknowledgedByName: "Operator",
    };
    v1Mock.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === MAINTENANCE_PAGE) return page([]);
      if (method === "GET" && path === FIRST_PAGE) return page([currentIncident]);
      if (method === "POST" && path === "/incidents/incident-1/acknowledge") {
        currentIncident = acknowledged;
        return acknowledged;
      }
      throw new Error(`Unexpected API request: ${method} ${path}`);
    });

    renderPage();

    expect(await screen.findByText(/Not acknowledged/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));

    expect(await screen.findByText(/Acknowledged by Operator/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Acknowledge" })).not.toBeInTheDocument();
  });

  it("adds an internal note and shows it on the incident", async () => {
    v1Mock.mockImplementation((method: string, path: string, body?: { body: string }) => {
      if (method === "GET" && path === MAINTENANCE_PAGE) return page([]);
      if (method === "GET" && path === FIRST_PAGE) return page([currentIncident]);
      if (method === "POST" && path === "/incidents/incident-1/notes" && body) {
        currentIncident = {
          ...currentIncident,
          notes: [
            {
              id: "note-1",
              body: body.body,
              authorName: "Operator",
              createdAt: "2026-08-24T08:06:00.000Z",
            },
          ],
        };
        return currentIncident;
      }
      throw new Error(`Unexpected API request: ${method} ${path}`);
    });

    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Note" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), {
      target: { value: "Rolled back the deploy." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));

    expect(await screen.findByText("Rolled back the deploy.")).toBeInTheDocument();
    expect(v1Mock).toHaveBeenCalledWith("POST", "/incidents/incident-1/notes", {
      body: "Rolled back the deploy.",
    });
  });

  it("links an automatic incident to its associated check", async () => {
    currentIncident = {
      ...incident,
      source: "automatic",
      checkId: "check-availability",
      checkName: "HTTP availability",
      title: "Public API: HTTP availability",
    };

    renderPage();

    expect(
      await screen.findByRole("link", { name: "Open check HTTP availability" })
    ).toHaveAttribute("href", "/app/monitoring/checks?checkId=check-availability");
  });

  it("loads long incident histories in manageable groups", async () => {
    const incidents = Array.from({ length: 21 }, (_, index) => ({
      ...incident,
      id: `incident-${index + 1}`,
      title: `Incident ${index + 1}`,
      updates: [],
    }));
    v1Mock.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === MAINTENANCE_PAGE) return page([]);
      if (method === "GET" && path === FIRST_PAGE) return page(incidents.slice(0, 20), "next");
      if (method === "GET" && path === `${INCIDENTS}&cursor=next`) return page(incidents.slice(20));
      throw new Error(`Unexpected API request: ${method} ${path}`);
    });

    renderPage();

    await screen.findByText("Incident 20");
    expect(screen.queryByText("Incident 21")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Incident 21")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });
});

describe("OperationsPage maintenance", () => {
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

  it("cancels a scheduled maintenance window", async () => {
    let current = maintenanceWindow;
    v1Mock.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === FIRST_PAGE) return page([]);
      if (method === "GET" && path === MAINTENANCE_PAGE) return page([current]);
      if (method === "POST" && path === "/maintenance-windows/maintenance-1/cancel") {
        current = { ...current, status: "cancelled" };
        return current;
      }
      throw new Error(`Unexpected API request: ${method} ${path}`);
    });

    renderPage("maintenance");

    expect(await screen.findByText("Database upgrade")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(await screen.findByText("cancelled")).toBeInTheDocument();
    expect(v1Mock).toHaveBeenCalledWith(
      "POST",
      "/maintenance-windows/maintenance-1/cancel",
      undefined
    );
  });
});

function renderPage(view: "incidents" | "maintenance" = "incidents") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <OperationsPage view={view} />
      </QueryClientProvider>
    </MemoryRouter>
  );
}
