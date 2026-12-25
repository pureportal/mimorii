import type { NotificationChannel, NotificationPolicy } from "../api/client";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { useEntitlement } from "../lib/billing";
import { NotificationPolicyDialog } from "./notification-policy-dialog";

vi.mock("../lib/auth", () => ({
  useAuth: () => ({ session: { user: { isGlobalAdmin: true } } }),
}));
vi.mock("../lib/api", () => ({
  api: vi.fn(),
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
}));

vi.mock("../lib/billing", () => ({ useEntitlement: vi.fn() }));

const apiMock = vi.mocked(api);
const entitlementMock = vi.mocked(useEntitlement);

const channel: NotificationChannel = {
  id: "00000000-0000-4000-8000-000000000001",
  uri: "mimorii://notification_channel/00000000-0000-4000-8000-000000000001",
  webUrl: "https://mimorii.test/open/notification_channel/00000000-0000-4000-8000-000000000001",
  teamId: "team-1",
  title: "Browser and Android",
  type: "push",
  target: "Aiko Tanaka",
  recipientUserIds: ["user-1"],
  enabled: true,
  lastDeliveryStatus: null,
  lastDeliveredAt: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

describe("NotificationPolicyDialog", () => {
  beforeEach(() => {
    apiMock.mockReset().mockResolvedValue(undefined);
    entitlementMock.mockReset().mockReturnValue(true);
  });
  afterEach(cleanup);

  it("starts a new rule with every event and All selected", () => {
    renderDialog(null);

    expect(screen.getByRole("checkbox", { name: "Incident updated" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Maintenance started" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "SLO breached" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "All" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: channel.title })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Enabled" })).toBeChecked();
  });

  it("preserves an explicit selection while editing", () => {
    renderDialog({
      id: "policy-1",
      uri: "mimorii://notification_policy/policy-1",
      webUrl: "https://mimorii.test/open/notification_policy/policy-1",
      teamId: "team-1",
      title: "Existing rule",
      events: ["incident_opened"],
      condition: { kind: "group", operator: "and", conditions: [] },
      allChannels: false,
      channelIds: [channel.id],
      channelNames: [channel.title],
      enabled: true,
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
    });

    expect(screen.getByRole("checkbox", { name: "All" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: channel.title })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Incident opened" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Incident updated" })).not.toBeChecked();
  });

  it("submits All without explicit channel IDs", async () => {
    renderDialog(null);
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Every event" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));

    await waitFor(() => expect(apiMock).toHaveBeenCalledOnce());
    const request = apiMock.mock.calls[0]?.[1] as RequestInit;
    expect(apiMock.mock.calls[0]?.[0]).toBe("/v1/notification-policies");
    expect(JSON.parse(request.body as string)).toMatchObject({
      teamId: "team-1",
      title: "Every event",
      events: expect.arrayContaining(["incident_opened", "resource_alert_triggered"]),
      allChannels: true,
      enabled: true,
    });
    expect(JSON.parse(request.body as string)).not.toHaveProperty("channelIds");
  });

  it("shows Upgrade in place of advanced conditions without Plus", () => {
    entitlementMock.mockReturnValue(false);
    renderDialog(null);

    expect(screen.getByRole("link", { name: "Upgrade" })).toHaveAttribute(
      "href",
      "/app/settings/plan"
    );
    expect(screen.queryByRole("button", { name: "Condition" })).not.toBeInTheDocument();
  });

  it("shows the condition editor with Plus", () => {
    renderDialog(null);

    expect(screen.getByRole("button", { name: "Condition" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Upgrade" })).not.toBeInTheDocument();
  });
});

function renderDialog(policy: NotificationPolicy | null) {
  return render(
    <MemoryRouter>
      <NotificationPolicyDialog
        open
        onOpenChange={vi.fn()}
        policy={policy}
        channels={[channel]}
        teamId="team-1"
        onSaved={vi.fn(async () => undefined)}
      />
    </MemoryRouter>
  );
}
