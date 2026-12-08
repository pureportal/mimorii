import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi, type Agent } from "./client";

export const agentsKey = ["get", "/agents"] as const;

export function useAgents(
  teamId: string,
  { enabled = true, refetchInterval }: { enabled?: boolean; refetchInterval?: number } = {}
) {
  const query = { teamId, limit: 100, responseFormat: "detailed" as const };
  return useQuery({
    queryKey: [...agentsKey, query],
    queryFn: () =>
      collectPages(async (cursor) => {
        const { data } = await mimoriiApi().client.GET("/agents", {
          params: { query: { ...query, cursor } },
        });
        return (
          data && {
            ...data,
            items: data.items.filter((item): item is Agent => "capabilities" in item),
          }
        );
      }),
    enabled,
    ...(refetchInterval ? { refetchInterval } : {}),
  });
}
