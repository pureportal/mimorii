import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi } from "./client";

export const trafficSitesKey = ["get", "/traffic-sites"] as const;
export const trafficSiteKey = ["get", "/traffic-sites/{trafficSiteId}"] as const;

export function useTrafficSites(teamId: string, refetchInterval?: number) {
  return useQuery({
    queryKey: [...trafficSitesKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/traffic-sites", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data
      ),
    ...(refetchInterval ? { refetchInterval } : {}),
  });
}

export function splitDomains(value: string): string[] {
  return value
    .split(",")
    .map((domain) => domain.trim())
    .filter(Boolean);
}
