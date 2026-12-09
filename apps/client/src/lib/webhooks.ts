import { useQuery } from "@tanstack/react-query";
import {
  collectPages,
  type CreatedWebhookSubscription,
  type WebhookDeliveriesPage,
  type WebhookEventType,
  type WebhookSubscription,
  type WebhookSubscriptionsPage,
} from "../api/client";
import { api, jsonBody } from "./api";

export const webhookSubscriptionsQueryKey = ["webhook-subscriptions"] as const;

export const webhookEventLabels: Record<WebhookEventType, string> = {
  "mimorii.incident.opened": "Incident opened",
  "mimorii.incident.resolved": "Incident resolved",
  "mimorii.monitor.down": "Monitor down",
  "mimorii.monitor.up": "Monitor up",
  "mimorii.maintenance.started": "Maintenance started",
  "mimorii.maintenance.ended": "Maintenance ended",
  "mimorii.log_alert.triggered": "Log alert triggered",
};

export const webhookEventTypes = Object.keys(webhookEventLabels) as WebhookEventType[];

export function useWebhookSubscriptions() {
  return useQuery({
    queryKey: webhookSubscriptionsQueryKey,
    queryFn: () =>
      collectPages((cursor) =>
        api<WebhookSubscriptionsPage>(
          `/v1/webhook-subscriptions?${new URLSearchParams({ limit: "100", ...(cursor ? { cursor } : {}) })}`
        )
      ),
  });
}

export function useWebhookDeliveries(subscription: WebhookSubscription | null) {
  return useQuery({
    queryKey: [...webhookSubscriptionsQueryKey, subscription?.id, "deliveries"],
    enabled: Boolean(subscription),
    queryFn: () =>
      api<WebhookDeliveriesPage>(
        `/v1/webhook-subscriptions/${subscription!.id}/deliveries?limit=50`
      ),
  });
}

export function createWebhookSubscription(input: {
  url: string;
  eventTypes: WebhookEventType[];
}): Promise<CreatedWebhookSubscription> {
  return api("/v1/webhook-subscriptions", { method: "POST", ...jsonBody(input) });
}

export function deleteWebhookSubscription(subscription: WebhookSubscription): Promise<void> {
  return api(`/v1/webhook-subscriptions/${subscription.id}`, { method: "DELETE" });
}

export function redeliverWebhookDelivery(deliveryId: string): Promise<void> {
  return api(`/v1/webhook-deliveries/${deliveryId}/redeliver`, { method: "POST" });
}
