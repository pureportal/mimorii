import type { ResourceSummary } from "@mimorii/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IncidentListItem } from "../api/client";
import { navigationGroups } from "../lib/app-navigation";
import { CommandPalette } from "./command-palette";
import { testCheck } from "../test/checks";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn<(path: string) => Promise<unknown>>() }));

vi.mock("../lib/api", async () => ({
  api: apiMock,
  ...(await import("../test/v1-api")).v1Api(async (_method, path) => ({
    items: await apiMock(path),
    nextCursor: null,
  })),
}));

const resource = {
  id: "resource-1",
  name: "Payments database",
  tags: ["payments"],
  status: "down",
} as ResourceSummary;
const check = testCheck("check-1", "PostgreSQL port", {
  type: "tcp",
  status: "down",
  config: { target: { host: "db.internal", port: 5432 } },
});
const incident = {
  id: "incident-1",
  title: "Elevated payment latency",
  status: "identified",
  resources: [{ id: "resource-1", name: "Payments database" }],
} as IncidentListItem;

function Location() {
  const location = useLocation();
  return <p data-testid="location">{`${location.pathname}${location.search}`}</p>;
}

describe("CommandPalette", () => {
  beforeEach(() => {
    apiMock.mockImplementation(async (path) => {
      if (path.endsWith("/resources")) return [resource];
      if (path.startsWith("/checks")) return [check];
      return [incident];
    });
  });
  afterEach(cleanup);

  it("searches records and navigates to the selected result with the keyboard", async () => {
    const onOpenChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/app"]}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  <CommandPalette
                    open
                    onOpenChange={onOpenChange}
                    teamId="team-1"
                    groups={navigationGroups}
                  />
                  <Location />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const input = screen.getByRole("combobox", { name: /Search pages/ });
    expect(screen.getByRole("option", { name: /Add resource/ })).toBeVisible();
    fireEvent.change(input, { target: { value: "payment" } });
    expect(await screen.findByRole("option", { name: /PostgreSQL port/ })).toBeVisible();
    const [first] = screen.getAllByRole("option");
    expect(first).toHaveTextContent(/^Payments database/);
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: /Elevated payment latency/ })).toBeVisible();

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/app/monitoring/checks?checkId=check-1"
    );
  });
});
