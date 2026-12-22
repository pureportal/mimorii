import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectedApp } from "../api/client";
import { ConnectedAppsCard } from "./connected-apps-card";

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, options?: RequestInit) => Promise<unknown>>(),
}));

vi.mock("../lib/api", () => ({ api: apiMock }));

const machdoch: ConnectedApp = {
  id: "0c4f3f0e-5b1f-4f61-9d65-6a4f0b6c2a11",
  kind: "oauth",
  name: "Machdoch",
  trust: { kind: "desktop" },
  scopes: ["mcp:read", "mcp:write", "mcp:execute"],
  tenantId: null,
  createdAt: "2026-11-10T08:00:00.000Z",
  lastUsedAt: null,
  expiresAt: null,
  toolCalls: 3,
};
const assistant: ConnectedApp = {
  id: "9a1f9d2c-1b6e-4b7a-8f3a-2c1d4e5f6a7b",
  kind: "oauth",
  name: "Operations assistant",
  trust: { kind: "verified", domain: "client.example" },
  scopes: ["mcp:read"],
  tenantId: null,
  createdAt: "2026-11-09T08:00:00.000Z",
  lastUsedAt: "2026-11-09T09:00:00.000Z",
  expiresAt: null,
  toolCalls: 1,
};

function renderCard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ConnectedAppsCard />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const listPath = "/v1/connected-apps?limit=100";

describe("ConnectedAppsCard", () => {
  beforeEach(() => {
    apiMock.mockReset();
  });
  afterEach(cleanup);

  it("lists connected apps and revokes one after confirmation", async () => {
    apiMock.mockImplementation(async (path, options) => {
      if (path === listPath && !options) return { items: [machdoch, assistant], nextCursor: null };
      if (options?.method === "DELETE") return undefined;
      throw new Error(`Unexpected request ${path}`);
    });
    renderCard();

    expect(await screen.findByText("Machdoch")).toBeVisible();
    expect(screen.getByText("Desktop app on this device")).toBeVisible();
    expect(screen.getByText("client.example")).toBeVisible();
    expect(
      screen.getByText(
        /^View monitoring data, Change monitoring data, Send data outside Mimorii · Created .* · 3 tool calls$/
      )
    ).toBeVisible();
    expect(screen.getByText(/^View monitoring data · Created .* · 1 tool call$/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Revoke Machdoch" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Revoke Machdoch?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revoke" }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith(`/v1/connected-apps/${machdoch.id}`, {
        method: "DELETE",
      })
    );
    await waitFor(() =>
      expect(apiMock.mock.calls.filter(([path]) => path === listPath)).toHaveLength(2)
    );
  });

  it("shows the recent tool calls of an app", async () => {
    apiMock.mockImplementation(async (path) => {
      if (path === listPath) return { items: [machdoch], nextCursor: null };
      if (path === `/v1/connected-apps/${machdoch.id}/tool-calls?limit=50`) {
        return {
          items: [
            {
              requestId: "call-1",
              tool: "update_resource",
              operation: "update_resource",
              at: "2026-11-10T09:00:00.000Z",
              write: true,
              outcome: "ok",
            },
          ],
          nextCursor: null,
        };
      }
      throw new Error(`Unexpected request ${path}`);
    });
    renderCard();

    fireEvent.click(await screen.findByText("Machdoch"));
    const dialog = await screen.findByRole("dialog", { name: "Machdoch" });
    expect(await within(dialog).findByText("update_resource")).toBeVisible();
    expect(within(dialog).getByText("Write")).toBeVisible();
  });

  it("shows an empty state", async () => {
    apiMock.mockResolvedValue({ items: [], nextCursor: null });
    renderCard();

    expect(await screen.findByText("No connected apps")).toBeVisible();
    expect(screen.getByRole("link", { name: "Connect" })).toHaveAttribute(
      "href",
      "/settings/connect-agent"
    );
  });
});
