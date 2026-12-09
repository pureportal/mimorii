import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/locale";
import { SignInActionPage } from "./sign-in-action-page";

const { refreshIdentity, recoverRequests } = vi.hoisted(() => ({
  refreshIdentity: vi.fn(async () => undefined),
  recoverRequests: [] as unknown[],
}));

vi.mock("../lib/auth-client", async () => {
  const { createAuthClient } = await import("@pureportal/auth-react");
  return {
    authClient: createAuthClient({
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : input.toString();
        if (init?.method === "POST" && url === "/auth/setup/recover") {
          recoverRequests.push(await new Response(init.body).json());
          return Response.json({ status: "signed_in" });
        }
        throw new Error(`Unexpected ${url}`);
      },
    }),
  };
});
vi.mock("../lib/auth", () => ({ useAuth: () => ({ refreshIdentity }) }));

function Destination() {
  const location = useLocation();
  return <p>{`Arrived at ${location.pathname}`}</p>;
}

function renderAction(hash: string) {
  window.location.hash = hash;
  render(
    <LocaleProvider>
      <MemoryRouter initialEntries={["/sign-in/action"]}>
        <Routes>
          <Route element={<Outlet context={{ theme: "dark" }} />}>
            <Route path="/sign-in/action" element={<SignInActionPage />} />
          </Route>
          <Route path="*" element={<Destination />} />
        </Routes>
      </MemoryRouter>
    </LocaleProvider>
  );
}

describe("SignInActionPage", () => {
  beforeEach(() => {
    refreshIdentity.mockClear();
    recoverRequests.length = 0;
  });

  afterEach(() => {
    cleanup();
    window.location.hash = "";
  });

  it("opens the requested page after a recovery sign-in", async () => {
    renderAction("#action=recover&token=recovery-token&return_to=%2Fapp%2Fmonitoring%2Fresources");

    expect(await screen.findByText("Arrived at /app/monitoring/resources")).toBeVisible();
    expect(recoverRequests).toEqual([{ token: "recovery-token" }]);
    expect(refreshIdentity).toHaveBeenCalledTimes(1);
  });

  it("opens account security after a recovery sign-in without a destination", async () => {
    renderAction("#action=recover&token=recovery-token");

    expect(await screen.findByText("Arrived at /app/account")).toBeVisible();
    expect(refreshIdentity).toHaveBeenCalledTimes(1);
  });
});
