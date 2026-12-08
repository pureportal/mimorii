import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi } from "./client";

export const statusPagesKey = ["get", "/status-pages"] as const;
export const statusPageSubscribersKey = [
  "get",
  "/status-pages/{statusPageId}/subscribers",
] as const;

export function useStatusPages(teamId: string) {
  return useQuery({
    queryKey: [...statusPagesKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/status-pages", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data
      ),
  });
}

export function useStatusPageSubscribers(statusPageId: string | undefined) {
  return useQuery({
    queryKey: [...statusPageSubscribersKey, statusPageId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/status-pages/{statusPageId}/subscribers", {
              params: { path: { statusPageId: statusPageId! }, query: { limit: 100, cursor } },
            })
          ).data
      ),
    enabled: Boolean(statusPageId),
  });
}
