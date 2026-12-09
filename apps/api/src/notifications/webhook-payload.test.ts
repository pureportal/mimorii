import { webhookFormatFor } from "@mimorii/contracts";
import { generateSecret, verifyWebhook } from "@pureportal/webhooks";
import { describe, expect, it } from "vitest";
import { webhookRequest, type WebhookNotification } from "./webhook-payload.js";

const payload = {
  title: "API is down",
  message: "HTTP 503 from https://api.example.com/health",
  severity: "warning",
  checkId: "check-1",
  resourceId: "resource-1",
  resourceIds: ["resource-1"],
};
const occurredAt = new Date("2026-11-27T10:00:00.000Z");
const sentAt = new Date("2026-11-27T10:00:05.000Z");

function notification(overrides: Partial<WebhookNotification> = {}): WebhookNotification {
  return {
    id: "delivery-1",
    teamId: "team-1",
    event: "check.degraded",
    payload,
    occurredAt,
    ...overrides,
  };
}

describe("webhook formats", () => {
  it("detects chat services from the webhook address", () => {
    expect(webhookFormatFor("https://hooks.slack.com/services/T/B/x")).toBe("slack");
    expect(webhookFormatFor("https://discord.com/api/webhooks/1/abc")).toBe("discord");
    expect(webhookFormatFor("https://contoso.webhook.office.com/webhookb2/x")).toBe("teams");
    expect(webhookFormatFor("https://prod-1.westeurope.logic.azure.com/workflows/x")).toBe("teams");
    expect(webhookFormatFor("https://chat.googleapis.com/v1/spaces/x/messages?key=k")).toBe(
      "google-chat"
    );
    expect(webhookFormatFor("https://ntfy.sh/mimorii-alerts")).toBe("ntfy");
    expect(webhookFormatFor("https://discord.com/channels/1")).toBe("json");
    expect(webhookFormatFor("https://example.com/hook")).toBe("json");
  });

  it("sends generic webhooks as signed Standard Webhooks envelopes", () => {
    const secret = generateSecret();
    const request = webhookRequest("https://example.com/hook", notification(), secret, sentAt);

    expect(request.contentType).toBe("application/json");
    expect(JSON.parse(request.body)).toEqual({
      type: "mimorii.check.degraded",
      id: "evt_delivery-1",
      occurredAt: "2026-11-27T10:00:00.000Z",
      tenant: null,
      subject: {
        uri: "mimorii://check/check-1",
        webUrl: expect.stringMatching(/\/open\/check\/check-1$/),
        title: "API is down",
      },
      data: {
        teamId: "team-1",
        message: "HTTP 503 from https://api.example.com/health",
        severity: "warning",
        resourceIds: ["resource-1"],
      },
    });
    expect(request.headers["webhook-id"]).toBe("evt_delivery-1");
    expect(() =>
      verifyWebhook(secret, new Headers(request.headers), request.body, sentAt)
    ).not.toThrow();
  });

  it("sends channel tests as their own event without a signature when no secret is set", () => {
    const request = webhookRequest(
      "https://example.com/hook",
      notification({
        event: "incident.updated",
        payload: { title: "Mimorii test notification", notificationChannelId: "channel-1" },
      }),
      null,
      sentAt
    );

    expect(JSON.parse(request.body)).toMatchObject({
      type: "mimorii.notification_channel.tested",
      subject: { uri: "mimorii://notification_channel/channel-1" },
    });
    expect(request.headers).toEqual({
      "webhook-id": "evt_delivery-1",
      "webhook-timestamp": String(sentAt.getTime() / 1000),
    });
  });

  it("renders chat messages with a link back to Mimorii", () => {
    const slack = JSON.parse(
      webhookRequest("https://hooks.slack.com/services/x", notification(), null, sentAt).body
    );
    expect(slack.text).toBe("API is down: HTTP 503 from https://api.example.com/health");
    expect(slack.blocks[1].elements[0].url).toMatch(/\/app\/monitoring\/resources\/resource-1$/);

    const discord = JSON.parse(
      webhookRequest("https://discord.com/api/webhooks/1/a", notification(), null, sentAt).body
    );
    expect(discord.embeds[0]).toMatchObject({
      title: "API is down",
      color: 0xf59e0b,
      timestamp: "2026-11-27T10:00:00.000Z",
    });

    const teams = JSON.parse(
      webhookRequest(
        "https://x.webhook.office.com/a",
        notification({ event: "incident.opened" }),
        null,
        sentAt
      ).body
    );
    expect(teams.attachments[0].content.body[0].text).toBe("API is down");
  });

  it("sends ntfy notifications as text with encoded headers", () => {
    const request = webhookRequest("https://ntfy.sh/topic", notification(), null, sentAt);
    expect(request.contentType).toBe("text/plain; charset=utf-8");
    expect(request.body).toBe(payload.message);
    expect(request.headers).toMatchObject({ priority: "high", tags: "warning" });
    expect(Buffer.from(request.headers.title!.slice(10, -2), "base64").toString()).toBe(
      "API is down"
    );
  });
});
