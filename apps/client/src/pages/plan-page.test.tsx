import type { BillingCheckout, BillingPlan } from "@mimorii/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { PlanPage } from "./plan-page";

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock("../lib/auth", () => ({ useAuth: useAuthMock }));
vi.mock("../lib/api", () => ({
  api: vi.fn(),
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
}));

const apiMock = vi.mocked(api);

const offers: BillingPlan["offers"] = [
  {
    offerId: "mimorii.plus.monthly.v1",
    plan: "plus",
    kind: "subscription",
    interval: "month",
    price: { amountMinor: 600, currency: "EUR" },
  },
  {
    offerId: "mimorii.plus.lifetime.v1",
    plan: "plus",
    kind: "one_time",
    interval: null,
    price: { amountMinor: 9900, currency: "EUR" },
  },
];

function planOf(plan: BillingPlan["plan"]): BillingPlan {
  return { plan, entitlements: [], limits: {}, validUntil: null, offers };
}

function renderPage(isGlobalAdmin: boolean) {
  useAuthMock.mockReturnValue({ session: { user: { isGlobalAdmin } } });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <PlanPage />
    </QueryClientProvider>
  );
}

describe("PlanPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    vi.spyOn(window, "open").mockReturnValue(null);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("offers Upgrade and Restore purchase on Free", async () => {
    apiMock.mockResolvedValue(planOf("free"));
    renderPage(true);

    expect(await screen.findByTestId("current-plan")).toHaveTextContent("Free");
    expect(await screen.findAllByRole("button", { name: "Upgrade" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Restore purchase" })).toBeEnabled();
    expect(screen.queryByRole("link", { name: /Manage plan/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "https://account.pureportal.io/legal/terms/mimorii"
    );
  });

  it("opens the hub checkout for the selected offer", async () => {
    const checkout: BillingCheckout = {
      intentId: "ci_1",
      url: "https://account.pureportal.io/checkout/ci_1",
      status: "open",
    };
    apiMock.mockImplementation(async (path: string) =>
      path === "/billing/checkout" ? checkout : planOf("free")
    );
    renderPage(true);

    const [monthly] = await screen.findAllByRole("button", { name: "Upgrade" });
    fireEvent.click(monthly!);

    await waitFor(() =>
      expect(window.open).toHaveBeenCalledWith(checkout.url, "_blank", "noopener")
    );
    expect(apiMock).toHaveBeenCalledWith(
      "/billing/checkout",
      expect.objectContaining({ body: JSON.stringify({ offerId: "mimorii.plus.monthly.v1" }) })
    );
  });

  it("shows Manage plan and Cancel subscription on Plus", async () => {
    apiMock.mockResolvedValue(planOf("plus"));
    renderPage(true);

    expect(await screen.findByTestId("current-plan")).toHaveTextContent("Plus");
    expect(screen.getByRole("link", { name: /Manage plan/ })).toHaveAttribute(
      "href",
      "https://account.pureportal.io/apps/mimorii"
    );
    expect(screen.getByRole("link", { name: /Cancel subscription/ })).toHaveAttribute(
      "href",
      "https://account.pureportal.io/cancel"
    );
    expect(screen.queryByRole("button", { name: "Upgrade" })).not.toBeInTheDocument();
  });

  it("only shows the plan to members who cannot buy", async () => {
    apiMock.mockResolvedValue(planOf("free"));
    renderPage(false);

    expect(await screen.findByTestId("current-plan")).toHaveTextContent("Free");
    expect(screen.queryByRole("button", { name: "Upgrade" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore purchase" })).not.toBeInTheDocument();
  });
});
