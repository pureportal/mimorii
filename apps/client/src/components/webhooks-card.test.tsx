import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebhookDelivery, WebhookSubscription } from "../api/client";
import { WebhooksCard } from "./webhooks-card";

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, options?: RequestInit) => Promise<unknown>>(),
}));

vi.mock("../lib/api", () => ({
  api: apiMock,
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
}));

const subscription: WebhookSubscription = {
  id: "a3f1c4d2-6b7e-4c1a-9f0d-2e8b5a7c9d11",
  url: "https://hooks.example.com/mimorii",
  eventTypes: ["mimorii.incident.opened", "mimorii.monitor.down"],
  createdAt: "2026-12-01T08:00:00.000Z",
  disabled: false,
};
const failedDelivery: WebhookDelivery = {
  id: "delivery-failed",
  eventType: "mimorii.monitor.down",
  status: "failed",
  attempts: 3,
  createdAt: "2026-12-09T11:00:00.000Z",
  lastAttemptAt: "2026-12-09T11:30:00.000Z",
  lastStatus: 500,
  lastError: "Server error",
};

function renderCard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <WebhooksCard />
    </QueryClientProvider>
  );
}

describe("WebhooksCard", () => {
  beforeEach(() => {
    apiMock.mockReset();
  });
  afterEach(cleanup);

  it("creates a subscription for the chosen events and shows the secret once", async () => {
    apiMock.mockImplementation(async (path, options) => {
      if (options?.method === "POST") {
        return { ...subscription, eventTypes: ["mimorii.incident.resolved"], secret: "whsec_abc" };
      }
      if (path.startsWith("/v1/webhook-subscriptions")) return { items: [], nextCursor: null };
      throw new Error(`Unexpected request ${path}`);
    });
    renderCard();

    expect(await screen.findByText("No webhooks")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    const form = await screen.findByRole("dialog", { name: "Create webhook" });
    const submit = within(form).getByRole("button", { name: "Create webhook" });
    expect(submit).toBeDisabled();
    fireEvent.change(within(form).getByLabelText("URL"), {
      target: { value: "https://hooks.example.com/mimorii" },
    });
    fireEvent.click(within(form).getByLabelText("Incident resolved"));
    fireEvent.click(submit);

    const shown = await screen.findByRole("dialog", { name: "Signing secret" });
    expect(within(shown).getByDisplayValue("whsec_abc")).toBeVisible();
    const [path, options] = apiMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(path).toBe("/v1/webhook-subscriptions");
    expect(JSON.parse(options!.body as string)).toEqual({
      url: "https://hooks.example.com/mimorii",
      eventTypes: ["mimorii.incident.resolved"],
    });
  });

  it("lists deliveries and redelivers a failed one", async () => {
    apiMock.mockImplementation(async (path, options) => {
      if (options?.method === "POST") return { ...failedDelivery, status: "pending" };
      if (path.includes("/deliveries")) return { items: [failedDelivery], nextCursor: null };
      if (path.startsWith("/v1/webhook-subscriptions")) {
        return { items: [subscription], nextCursor: null };
      }
      throw new Error(`Unexpected request ${path}`);
    });
    renderCard();

    expect(await screen.findByText("Incident opened, Monitor down")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: `Deliveries to ${subscription.url}` }));
    const dialog = await screen.findByRole("dialog", { name: "Deliveries" });
    expect(await within(dialog).findByText("Monitor down")).toBeVisible();
    expect(within(dialog).getByText("failed")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Redeliver" }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith("/v1/webhook-deliveries/delivery-failed/redeliver", {
        method: "POST",
      })
    );
  });
});
