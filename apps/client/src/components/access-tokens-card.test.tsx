import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectedApp } from "../api/client";
import { AccessTokensCard } from "./access-tokens-card";

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, options?: RequestInit) => Promise<unknown>>(),
}));

vi.mock("../lib/api", () => ({
  api: apiMock,
  ApiError: class extends Error {},
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
}));
vi.mock("../lib/auth", () => ({
  useAuth: () => ({ session: { user: { email: "user@example.com" } } }),
}));

const token: ConnectedApp = {
  id: "5d0c7a43-2f2e-4e44-a4a5-8f6f1c1f7d10",
  kind: "personal_access_token",
  name: "Deploy script",
  trust: null,
  scopes: ["mcp:read"],
  tenantId: null,
  createdAt: "2026-11-10T08:00:00.000Z",
  lastUsedAt: null,
  expiresAt: "2027-02-08T08:00:00.000Z",
  toolCalls: 0,
};
const oauthApp: ConnectedApp = { ...token, id: "oauth-app", kind: "oauth", name: "Machdoch" };

function renderCard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AccessTokensCard />
    </QueryClientProvider>
  );
}

describe("AccessTokensCard", () => {
  beforeEach(() => {
    apiMock.mockReset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("lists only access tokens", async () => {
    apiMock.mockResolvedValue({ items: [token, oauthApp], nextCursor: null });
    renderCard();

    expect(await screen.findByText("Deploy script")).toBeVisible();
    expect(screen.queryByText("Machdoch")).not.toBeInTheDocument();
  });

  it("creates a write token and shows it once", async () => {
    apiMock.mockImplementation(async (path, options) => {
      if (options?.method === "POST") {
        return {
          id: "new-token",
          name: "CI",
          scopes: ["mcp:read", "mcp:write"],
          expiresAt: "2027-12-09T12:00:00.000Z",
          token: "mimorii_pat_secret",
        };
      }
      if (path.startsWith("/v1/connected-apps")) return { items: [], nextCursor: null };
      throw new Error(`Unexpected request ${path}`);
    });
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "Create" }));
    const form = await screen.findByRole("dialog", { name: "Create access token" });
    fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "CI" } });
    fireEvent.click(within(form).getByRole("switch", { name: "Write access" }));
    fireEvent.change(within(form).getByLabelText("Expires"), { target: { value: "365" } });
    fireEvent.click(within(form).getByRole("button", { name: "Create token" }));

    const shown = await screen.findByRole("dialog", { name: "Access token" });
    expect(within(shown).getByDisplayValue("mimorii_pat_secret")).toBeVisible();
    const [, options] = apiMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(options!.body as string)).toEqual({
      name: "CI",
      scopes: ["mcp:read", "mcp:write"],
      expiresAt: "2027-12-09T12:00:00.000Z",
    });
    await waitFor(() =>
      expect(
        apiMock.mock.calls.filter(([path]) => path.startsWith("/v1/connected-apps"))
      ).toHaveLength(2)
    );
  });
});
