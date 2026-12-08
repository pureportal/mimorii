import { useQuery } from "@tanstack/react-query";
import { mimoriiApi } from "./client";

export const overviewKey = ["get", "/teams/{teamId}/overview"] as const;

export function useTeamOverview(
  teamId: string | undefined,
  { refetchInterval }: { refetchInterval: number }
) {
  return useQuery({
    queryKey: [...overviewKey, teamId],
    queryFn: async () =>
      (
        await mimoriiApi().client.GET("/teams/{teamId}/overview", {
          params: { path: { teamId: teamId! } },
        })
      ).data!,
    enabled: Boolean(teamId),
    refetchInterval,
  });
}
