import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/locale";
import { SignInPage } from "./sign-in-page";

const { authRoutes } = vi.hoisted(() => ({
  authRoutes: new Map<string, unknown>([
    [
      "GET /auth/config",
      {
        appName: "Mimorii",
        methods: { passkey: false, email: true, password: true },
        usernames: false,
        emailLink: false,
        registration: "closed",
        rpId: "localhost",
        setup: null,
        operatorProvidesLegal: true,
        legal: null,
      },
    ],
    ["GET /auth/session", { user: null, secondFactorPending: false }],
    [
      "GET /auth/providers",
      { pureportal: false, brokered: [], steam: false, organizations: false, connections: [] },
    ],
  ]),
}));

vi.mock("../lib/auth-client", async () => {
  const { createAuthClient } = await import("@pureportal/auth-react");
  return {
    authClient: createAuthClient({
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : input.toString();
        const body = authRoutes.get(`${init?.method ?? "GET"} ${url}`);
        if (body === undefined) throw new Error(`Unexpected ${url}`);
        return Response.json(body);
      },
    }),
  };
});
vi.mock("../lib/auth", () => ({
  useAuth: () => ({ session: null, profileReady: true, refreshIdentity: vi.fn() }),
}));

function renderSignIn(entry = "/sign-in?returnTo=%2Fapp%2Fchecks") {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route element={<Outlet context={{ theme: "dark" }} />}>
              <Route path="/sign-in" element={<SignInPage />} />
              <Route path="/setup" element={<h1>Setup</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

describe("SignInPage", () => {
  afterEach(cleanup);

  it("renders the PurePortal sign-in screen", async () => {
    renderSignIn();

    expect(await screen.findByRole("textbox", { name: /email/i })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Sign in to Mimorii" })).toBeVisible();
  });

  it("opens account creation from the landing page", async () => {
    const config = authRoutes.get("GET /auth/config") as Record<string, unknown>;
    authRoutes.set("GET /auth/config", { ...config, registration: "open" });
    try {
      renderSignIn("/sign-in?create=1");
      expect(
        await screen.findByRole("heading", { name: "Create your Mimorii account" })
      ).toBeVisible();
    } finally {
      authRoutes.set("GET /auth/config", config);
    }
  });

  it("opens setup while the installation has no owner", async () => {
    const config = authRoutes.get("GET /auth/config") as Record<string, unknown>;
    authRoutes.set("GET /auth/config", { ...config, setup: "owner" });
    try {
      renderSignIn();
      expect(await screen.findByRole("heading", { name: "Setup" })).toBeVisible();
    } finally {
      authRoutes.set("GET /auth/config", config);
    }
  });
});
