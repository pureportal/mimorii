import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi } from "./client";

export const logSourcesKey = ["get", "/log-sources"] as const;
export const logSettingsKey = ["get", "/teams/{teamId}/log-settings"] as const;

export function useLogSources(
  teamId: string,
  { enabled = true, refetchInterval }: { enabled?: boolean; refetchInterval: number }
) {
  return useQuery({
    queryKey: [...logSourcesKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/log-sources", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data
      ),
    enabled,
    refetchInterval,
  });
}

export function useLogSettings(teamId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...logSettingsKey, teamId],
    queryFn: async () =>
      (
        await mimoriiApi().client.GET("/teams/{teamId}/log-settings", {
          params: { path: { teamId } },
        })
      ).data!,
    enabled,
  });
}

export const savedLogSearchesKey = ["get", "/saved-log-searches"] as const;

export function useSavedLogSearches(teamId: string) {
  return useQuery({
    queryKey: [...savedLogSearchesKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/saved-log-searches", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data
      ),
  });
}

export const logAlertsKey = ["get", "/log-alerts"] as const;

export function useLogAlerts(teamId: string, { refetchInterval }: { refetchInterval: number }) {
  return useQuery({
    queryKey: [...logAlertsKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/log-alerts", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data
      ),
    refetchInterval,
  });
}
