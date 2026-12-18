import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OAuthConsentPage } from "./oauth-consent-page";

const { apiMock, session } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, options?: RequestInit) => Promise<unknown>>(),
  session: { current: { user: { id: "user-1" } } as unknown },
}));

vi.mock("../lib/api", () => ({
  api: apiMock,
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
}));
vi.mock("../lib/auth", () => ({
  useAuth: () => ({ session: session.current, profileReady: true }),
}));
vi.mock("../components/brand", () => ({ Brand: () => null }));

const replace = vi.fn();

function renderPage(search = "?request=request-1") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/oauth/consent${search}`]}>
        <Routes>
          <Route path="/oauth/consent" element={<OAuthConsentPage />} />
          <Route path="/sign-in" element={<p>Sign in</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("OAuthConsentPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    replace.mockReset();
    session.current = { user: { id: "user-1" } };
    vi.stubGlobal("location", { replace });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("allows the client with the chosen scopes", async () => {
    apiMock.mockImplementation(async (path, options) => {
      if (path === "/v1/authorization-requests/request-1") {
        return {
          status: "ready",
          clientName: "Machdoch",
          logoUri: null,
          trust: { kind: "desktop" },
          purpose: "mcp",
          scopes: ["mcp:read", "mcp:write"],
        };
      }
      if (path === "/v1/authorization-requests/request-1/decide" && options?.method === "POST") {
        return { location: "http://127.0.0.1:43110/callback?code=abc&state=xyz" };
      }
      throw new Error(`Unexpected request ${path}`);
    });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Connect Machdoch" })).toBeVisible();
    expect(screen.getByText("Desktop app on this device")).toBeVisible();
    expect(screen.getByRole("switch", { name: "View monitoring data" })).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: "Change monitoring data" }));
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("http://127.0.0.1:43110/callback?code=abc&state=xyz")
    );
    const [, options] = apiMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(options!.body as string)).toEqual({
      decision: "allow",
      scopes: ["mcp:read"],
    });
  });

  it("asks once to sign in to a first-party app on the device", async () => {
    apiMock.mockImplementation(async (path, options) => {
      if (path === "/v1/authorization-requests/request-1") {
        return {
          status: "ready",
          clientName: "Mimorii for Android",
          logoUri: null,
          trust: { kind: "desktop" },
          purpose: "first_party",
          scopes: [],
        };
      }
      if (path === "/v1/authorization-requests/request-1/decide" && options?.method === "POST") {
        return { location: "app.mimorii.client:/oauth/callback?code=abc&state=xyz" };
      }
      throw new Error(`Unexpected request ${path}`);
    });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Sign in to Mimorii for Android" })
    ).toBeVisible();
    expect(screen.getByText("App on this device")).toBeVisible();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("app.mimorii.client:/oauth/callback?code=abc&state=xyz")
    );
    const [, options] = apiMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(options!.body as string)).toEqual({ decision: "allow" });
  });

  it("follows a remembered consent without asking", async () => {
    apiMock.mockResolvedValue({ status: "redirect", location: "https://client.example/cb?code=1" });
    renderPage();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("https://client.example/cb?code=1"));
    expect(screen.queryByRole("button", { name: "Allow" })).not.toBeInTheDocument();
  });

  it("explains an invalid request", async () => {
    apiMock.mockResolvedValue({ status: "invalid", message: "The request has expired" });
    renderPage();

    expect(await screen.findByText("The request has expired")).toBeVisible();
  });

  it("sends signed-out users to sign in", async () => {
    session.current = null;
    renderPage();

    expect(await screen.findByText("Sign in")).toBeVisible();
    expect(apiMock).not.toHaveBeenCalled();
  });
});
