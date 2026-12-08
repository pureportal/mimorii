import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi, type NotificationPolicy } from "./client";

export const notificationChannelsKey = ["get", "/notification-channels"] as const;
export const notificationPoliciesKey = ["get", "/notification-policies"] as const;
export const notificationDeliveriesKey = ["get", "/notification-deliveries"] as const;

export function useNotificationChannels(teamId: string, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: [...notificationChannelsKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/notification-channels", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data
      ),
    enabled,
  });
}

export function useNotificationPolicies(teamId: string, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: [...notificationPoliciesKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/notification-policies", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data as { items: NotificationPolicy[]; nextCursor: string | null } | undefined
      ),
    enabled,
  });
}

export function useNotificationDeliveries(teamId: string, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: [...notificationDeliveriesKey, teamId],
    queryFn: async () =>
      (
        await mimoriiApi().client.GET("/notification-deliveries", {
          params: { query: { teamId, limit: 100 } },
        })
      ).data!.items,
    enabled,
  });
}
