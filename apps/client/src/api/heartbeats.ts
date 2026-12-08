import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi, type Heartbeat } from "./client";

export const heartbeatsKey = ["get", "/heartbeats"] as const;

export function useHeartbeats(
  teamId: string,
  { resourceId, refetchInterval }: { resourceId?: string; refetchInterval?: number } = {}
) {
  const query = {
    teamId,
    limit: 100,
    responseFormat: "detailed" as const,
    ...(resourceId ? { resourceId } : {}),
  };
  return useQuery({
    queryKey: [...heartbeatsKey, query],
    queryFn: () =>
      collectPages(async (cursor) => {
        const { data } = await mimoriiApi().client.GET("/heartbeats", {
          params: { query: { ...query, cursor } },
        });
        return (
          data && {
            ...data,
            items: data.items.filter((item): item is Heartbeat => "timeline" in item),
          }
        );
      }),
    ...(refetchInterval ? { refetchInterval } : {}),
  });
}
