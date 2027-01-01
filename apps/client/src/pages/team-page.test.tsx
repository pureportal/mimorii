import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { testTeam } from "../test/teams";
import { page } from "../test/checks";
import { TeamPage } from "./team-page";

const { v1Mock, useAuthMock } = vi.hoisted(() => ({
  v1Mock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock("../lib/api", async () => (await import("../test/v1-api")).v1Api(v1Mock));
vi.mock("../lib/auth", () => ({ useAuth: useAuthMock }));
vi.mock("../lib/billing", () => ({
  useBillingPlan: () => ({ isLoading: false }),
  useEntitlement: () => false,
}));

function renderTeam(role: "owner" | "member", isGlobalAdmin = false) {
  const team = testTeam("team-1", "Operations", role);
  v1Mock.mockResolvedValue(page([]));
  useAuthMock.mockReturnValue({
    session: { user: { id: "user-1", isGlobalAdmin }, teams: [team] },
    activeTeam: team,
    refreshIdentity: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <TeamPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("TeamPage on the free plan", () => {
  afterEach(cleanup);

  it("lets a member without an own team create one", async () => {
    renderTeam("member");
    expect(await screen.findByRole("button", { name: "New team" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Upgrade" })).not.toBeInTheDocument();
  });

  it("offers Upgrade to an administrator who already owns a team", async () => {
    renderTeam("owner", true);
    expect(await screen.findByRole("link", { name: "Upgrade" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "New team" })).not.toBeInTheDocument();
  });

  it("offers no purchase to people who cannot buy", async () => {
    renderTeam("owner");
    expect(await screen.findByRole("button", { name: "Invite" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Upgrade" })).not.toBeInTheDocument();
  });
});
