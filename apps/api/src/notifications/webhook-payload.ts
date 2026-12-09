import { webhookFormatFor, type NotificationEvent } from "@mimorii/contracts";
import { signWebhook } from "@pureportal/webhooks";
import { entityLinks } from "../common/entity-links.js";
import { publicBaseUrl } from "../common/public-url.js";
import { PermanentNotificationDeliveryError } from "./notification-delivery.errors.js";
import { notificationMessage, type PushMessage } from "./notification-message.js";

export interface WebhookRequest {
  contentType: string;
  body: string;
  headers: Record<string, string>;
}

export interface WebhookNotification {
  id: string;
  teamId: string;
  event: NotificationEvent;
  payload: Record<string, unknown>;
  occurredAt: Date;
}

interface EnvelopeEvent {
  type: string;
  subjectType: string;
  subjectKey: string;
}

const envelopeEvents: Record<NotificationEvent, EnvelopeEvent> = {
  "incident.opened": {
    type: "mimorii.incident.opened",
    subjectType: "incident",
    subjectKey: "incidentId",
  },
  "incident.updated": {
    type: "mimorii.incident.updated",
    subjectType: "incident",
    subjectKey: "incidentId",
  },
  "incident.resolved": {
    type: "mimorii.incident.resolved",
    subjectType: "incident",
    subjectKey: "incidentId",
  },
  "check.degraded": { type: "mimorii.check.degraded", subjectType: "check", subjectKey: "checkId" },
  "check.recovered": {
    type: "mimorii.check.recovered",
    subjectType: "check",
    subjectKey: "checkId",
  },
  "maintenance.started": {
    type: "mimorii.maintenance.started",
    subjectType: "maintenance_window",
    subjectKey: "maintenanceId",
  },
  "maintenance.completed": {
    type: "mimorii.maintenance.completed",
    subjectType: "maintenance_window",
    subjectKey: "maintenanceId",
  },
  "slo.breached": {
    type: "mimorii.objective.breached",
    subjectType: "objective",
    subjectKey: "objectiveId",
  },
  "resource.alert.triggered": {
    type: "mimorii.resource_alert.triggered",
    subjectType: "resource_alert",
    subjectKey: "alertRuleId",
  },
  "resource.alert.recovered": {
    type: "mimorii.resource_alert.recovered",
    subjectType: "resource_alert",
    subjectKey: "alertRuleId",
  },
};

const channelTested: EnvelopeEvent = {
  type: "mimorii.notification_channel.tested",
  subjectType: "notification_channel",
  subjectKey: "notificationChannelId",
};

export function webhookRequest(
  url: string,
  notification: WebhookNotification,
  secret: string | null,
  sentAt: Date
): WebhookRequest {
  const { event, payload } = notification;
  const timestamp = notification.occurredAt.toISOString();
  const message = notificationMessage(event, payload);
  const link = `${publicBaseUrl()}${message.path}`;
  const json = (value: unknown): WebhookRequest => ({
    contentType: "application/json",
    body: JSON.stringify(value),
    headers: {},
  });
  switch (webhookFormatFor(url)) {
    case "slack":
      return json({
        text: `${message.title}: ${message.body}`,
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: `*${message.title}*\n${message.body}` },
          },
          {
            type: "actions",
            elements: [
              { type: "button", text: { type: "plain_text", text: "Open in Mimorii" }, url: link },
            ],
          },
        ],
      });
    case "discord":
      return json({
        embeds: [
          {
            title: message.title,
            description: message.body,
            url: link,
            color: message.severity === "warning" ? 0xf59e0b : 0x6366f1,
            timestamp,
          },
        ],
      });
    case "teams":
      return json({
        type: "message",
        attachments: [
          {
            contentType: "application/vnd.microsoft.card.adaptive",
            content: {
              $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
              type: "AdaptiveCard",
              version: "1.4",
              body: [
                {
                  type: "TextBlock",
                  text: message.title,
                  weight: "Bolder",
                  size: "Medium",
                  wrap: true,
                },
                { type: "TextBlock", text: message.body, wrap: true },
              ],
              actions: [{ type: "Action.OpenUrl", title: "Open in Mimorii", url: link }],
            },
          },
        ],
      });
    case "google-chat":
      return json({ text: `*${message.title}*\n${message.body}\n${link}` });
    case "ntfy":
      return {
        contentType: "text/plain; charset=utf-8",
        body: message.body,
        headers: {
          title: `=?UTF-8?B?${Buffer.from(message.title).toString("base64")}?=`,
          click: link,
          tags: message.severity === "warning" ? "warning" : "information_source",
          priority: message.severity === "warning" ? "high" : "default",
        },
      };
    case "json":
      return standardWebhook(notification, message, secret, sentAt);
  }
}

function standardWebhook(
  notification: WebhookNotification,
  message: PushMessage,
  secret: string | null,
  sentAt: Date
): WebhookRequest {
  const { payload } = notification;
  const envelopeEvent =
    typeof payload.notificationChannelId === "string"
      ? channelTested
      : envelopeEvents[notification.event];
  const subjectId = payload[envelopeEvent.subjectKey];
  if (typeof subjectId !== "string") {
    throw new PermanentNotificationDeliveryError(`${notification.event} has no subject`);
  }
  const id = `evt_${notification.id}`;
  const body = JSON.stringify({
    type: envelopeEvent.type,
    id,
    occurredAt: notification.occurredAt.toISOString(),
    tenant: null,
    subject: { ...entityLinks(envelopeEvent.subjectType, subjectId), title: message.title },
    data: {
      teamId: notification.teamId,
      message: message.body,
      severity: message.severity,
      ...(Array.isArray(payload.resourceIds) ? { resourceIds: payload.resourceIds } : {}),
    },
  });
  return {
    contentType: "application/json",
    body,
    headers: secret
      ? { ...signWebhook(secret, id, sentAt, body) }
      : { "webhook-id": id, "webhook-timestamp": String(Math.floor(sentAt.getTime() / 1000)) },
  };
}
