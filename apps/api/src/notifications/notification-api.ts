import {
  fromSnakeCase,
  notificationEvents,
  snakeCase,
  toSnakeConditionGroup,
  type NotificationChannelSummary,
  type NotificationDeliverySummary,
  type NotificationEvent,
  type NotificationPolicySummary,
} from "@mimorii/contracts";
import { entityLinks, isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type {
  NotificationChannel,
  NotificationDelivery,
  NotificationPolicy,
} from "../contract/notifications.js";

export function fromApiEvents(events: NotificationPolicy["events"]): NotificationEvent[] {
  return events.map((event) => fromSnakeCase(notificationEvents, event));
}

export function toApiChannel(channel: NotificationChannelSummary): NotificationChannel {
  return {
    id: channel.id,
    ...entityLinks("notification_channel", channel.id),
    title: channel.name,
    createdAt: isoTimestamp(channel.createdAt),
    updatedAt: isoTimestamp(channel.updatedAt),
    teamId: channel.teamId,
    type: channel.type,
    target: channel.target,
    recipientUserIds: channel.recipientUserIds,
    enabled: channel.enabled,
    lastDeliveryStatus: channel.lastDeliveryStatus,
    lastDeliveredAt: isoTimestampOrNull(channel.lastDeliveredAt),
  };
}

export function toApiPolicy(policy: NotificationPolicySummary): NotificationPolicy {
  return {
    id: policy.id,
    ...entityLinks("notification_policy", policy.id),
    title: policy.name,
    createdAt: isoTimestamp(policy.createdAt),
    updatedAt: isoTimestamp(policy.updatedAt),
    teamId: policy.teamId,
    events: policy.events.map(snakeCase),
    condition: toSnakeConditionGroup(policy.condition),
    allChannels: policy.allChannels,
    channelIds: policy.channelIds,
    channelNames: policy.channelNames,
    enabled: policy.enabled,
  };
}

export function toApiDelivery(delivery: NotificationDeliverySummary): NotificationDelivery {
  return {
    id: delivery.id,
    channelId: delivery.channelId,
    channelName: delivery.channelName,
    event: snakeCase(delivery.event),
    status: delivery.status,
    attempts: delivery.attempts,
    error: delivery.error,
    deliveredAt: isoTimestampOrNull(delivery.deliveredAt),
    createdAt: isoTimestamp(delivery.createdAt),
  };
}
