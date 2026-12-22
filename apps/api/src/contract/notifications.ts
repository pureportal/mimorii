import {
  notificationChannelTypes,
  notificationConditionOperators,
  notificationEvents,
  type SnakeNotificationConditionGroup,
} from "@mimorii/contracts";
import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import * as z from "zod";
import { snakeEnum, teamId, teamQuery, untrustedText } from "./shared.js";

const TAG = "Notifications";
const AREA = "notifications";

const notificationChannelId = id.describe(
  "Notification channel ID. Find channels with list_notification_channels."
);
const notificationPolicyId = id.describe(
  "Notification policy ID. Find policies with list_notification_policies."
);
const notificationDeliveryId = id.describe(
  "Notification delivery ID. Find deliveries with list_notification_deliveries."
);
const deliveryStatus = z.enum(["pending", "delivered", "failed"]);
const event = snakeEnum(notificationEvents);
const conditionOperator = snakeEnum(notificationConditionOperators);

const conditionValue = z.union([
  z.string().max(500),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.union([z.string().max(500), z.number()])).max(100),
]);

const condition = z.object({
  kind: z.literal("condition"),
  field: z
    .string()
    .min(1)
    .max(100)
    .describe("Event payload field, for example impact or resource.name."),
  operator: conditionOperator,
  value: conditionValue.optional(),
});

export const conditionGroup: z.ZodType<SnakeNotificationConditionGroup> = z.lazy(() =>
  z.object({
    kind: z.literal("group"),
    operator: z.enum(["and", "or"]),
    conditions: z.array(z.union([condition, conditionGroup])).max(50),
  })
);

export const notificationChannel = entity({
  teamId,
  type: z.enum(notificationChannelTypes),
  target: z.string().describe("Recipients, webhook address or member count, without secrets."),
  recipientUserIds: z.array(id),
  enabled: z.boolean(),
  lastDeliveryStatus: deliveryStatus.nullable(),
  lastDeliveredAt: timestamp.nullable(),
});

export const notificationPolicy = entity({
  teamId,
  events: z.array(event),
  condition: conditionGroup,
  allChannels: z.boolean(),
  channelIds: z.array(id),
  channelNames: z.array(z.string()),
  enabled: z.boolean(),
});

export const notificationDelivery = z.object({
  id,
  channelId: id,
  channelName: z.string(),
  event,
  status: deliveryStatus,
  attempts: z.number().int().min(0),
  error: untrustedText(500).nullable(),
  deliveredAt: timestamp.nullable(),
  createdAt: timestamp,
});

const channelSettings = {
  emailRecipients: z
    .array(z.email().max(254))
    .min(1)
    .max(20)
    .describe("Email addresses for email channels."),
  webhookUrl: z.url().max(2048).describe("Address that webhook channels post to."),
  webhookSecret: z
    .string()
    .max(200)
    .regex(/^(whsec_[A-Za-z0-9+/]{24,}={0,2})?$/)
    .describe(
      "Standard Webhooks signing secret (whsec_ followed by base64) for webhook channels. An empty string removes it."
    ),
  pushUserIds: z.array(id).min(1).max(100).describe("Team members who get push notifications."),
  enabled: z.boolean(),
};

const policySettings = {
  events: z.array(event).min(1).max(notificationEvents.length),
  condition: conditionGroup.describe(
    'Condition on the event payload. { "kind": "group", "operator": "and", "conditions": [] } matches every event.'
  ),
  allChannels: z.boolean().describe("Send to every channel, including channels added later."),
  channelIds: z.array(id).max(20),
  enabled: z.boolean(),
};

export type NotificationChannel = z.infer<typeof notificationChannel>;
export type NotificationPolicy = z.infer<typeof notificationPolicy>;
export type NotificationDelivery = z.infer<typeof notificationDelivery>;

export const notificationsContract = {
  channels: operation({
    method: "GET",
    path: "/notification-channels",
    operationId: "list_notification_channels",
    summary: "List notification channels",
    description: "Lists a team's email, webhook and push channels with their last delivery.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(notificationChannel)),
  createChannel: operation({
    method: "POST",
    path: "/notification-channels",
    operationId: "create_notification_channel",
    summary: "Create a notification channel",
    description:
      "Creates an email, webhook or push channel. Email needs emailRecipients, webhook needs webhookUrl, push needs pushUserIds.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    scope: "mcp:execute",
    confirm: true,
    openWorld: true,
  })
    .input(
      z.object({
        teamId,
        title: title.max(100),
        type: z.enum(notificationChannelTypes),
        emailRecipients: channelSettings.emailRecipients.optional(),
        webhookUrl: channelSettings.webhookUrl.optional(),
        webhookSecret: channelSettings.webhookSecret.optional(),
        pushUserIds: channelSettings.pushUserIds.optional(),
        enabled: channelSettings.enabled.optional(),
      })
    )
    .output(notificationChannel),
  updateChannel: operation({
    method: "PATCH",
    path: "/notification-channels/{notificationChannelId}",
    operationId: "update_notification_channel",
    summary: "Update a notification channel",
    description: "Renames, pauses or changes the recipients of a channel. Its type cannot change.",
    tag: TAG,
    area: AREA,
    scope: "mcp:execute",
    confirm: true,
    openWorld: true,
  })
    .input(
      z.object({
        notificationChannelId,
        title: title.max(100).optional(),
        emailRecipients: channelSettings.emailRecipients.optional(),
        webhookUrl: channelSettings.webhookUrl.optional(),
        webhookSecret: channelSettings.webhookSecret.optional(),
        pushUserIds: channelSettings.pushUserIds.optional(),
        enabled: channelSettings.enabled.optional(),
      })
    )
    .output(notificationChannel),
  removeChannel: operation({
    method: "DELETE",
    path: "/notification-channels/{notificationChannelId}",
    operationId: "delete_notification_channel",
    summary: "Delete a notification channel",
    description: "Deletes a channel. Policies that sent only to this channel are deleted with it.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ notificationChannelId }))
    .output(z.void()),
  testChannel: operation({
    method: "POST",
    path: "/notification-channels/{notificationChannelId}/test",
    operationId: "test_notification_channel",
    summary: "Send a test notification",
    description: "Sends a test notification through a channel right away and returns the delivery.",
    tag: TAG,
    area: AREA,
    scope: "mcp:execute",
    openWorld: true,
  })
    .input(z.object({ notificationChannelId }))
    .output(notificationDelivery),
  policies: operation({
    method: "GET",
    path: "/notification-policies",
    operationId: "list_notification_policies",
    summary: "List notification policies",
    description: "Lists the rules that decide which events go to which channels.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(notificationPolicy)),
  createPolicy: operation({
    method: "POST",
    path: "/notification-policies",
    operationId: "create_notification_policy",
    summary: "Create a notification policy",
    description:
      "Creates a rule that sends matching events to channels. Set allChannels or list channelIds.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(
      z.object({
        teamId,
        title: title.max(100),
        events: policySettings.events,
        condition: policySettings.condition,
        allChannels: policySettings.allChannels.optional(),
        channelIds: policySettings.channelIds.optional(),
        enabled: policySettings.enabled.optional(),
      })
    )
    .output(notificationPolicy),
  updatePolicy: operation({
    method: "PATCH",
    path: "/notification-policies/{notificationPolicyId}",
    operationId: "update_notification_policy",
    summary: "Update a notification policy",
    description: "Changes a policy's events, condition, channels or state.",
    tag: TAG,
    area: AREA,
  })
    .input(
      z.object({
        notificationPolicyId,
        title: title.max(100).optional(),
        events: policySettings.events.optional(),
        condition: policySettings.condition.optional(),
        allChannels: policySettings.allChannels.optional(),
        channelIds: policySettings.channelIds.optional(),
        enabled: policySettings.enabled.optional(),
      })
    )
    .output(notificationPolicy),
  removePolicy: operation({
    method: "DELETE",
    path: "/notification-policies/{notificationPolicyId}",
    operationId: "delete_notification_policy",
    summary: "Delete a notification policy",
    description: "Deletes a policy; its events are no longer sent.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ notificationPolicyId }))
    .output(z.void()),
  deliveries: operation({
    method: "GET",
    path: "/notification-deliveries",
    operationId: "list_notification_deliveries",
    summary: "List notification deliveries",
    description: "Lists recent notification deliveries, newest first, with their status and error.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(notificationDelivery)),
  retryDelivery: operation({
    method: "POST",
    path: "/notification-deliveries/{notificationDeliveryId}/retry",
    operationId: "retry_notification_delivery",
    summary: "Retry a notification delivery",
    description: "Sends a failed delivery again right away and returns the new delivery.",
    tag: TAG,
    area: AREA,
    scope: "mcp:execute",
    openWorld: true,
  })
    .input(z.object({ notificationDeliveryId }))
    .output(notificationDelivery),
};
