import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi, type Resource } from "./client";

export const resourcesKey = ["get", "/resources"] as const;

export function useResources(
  teamId: string,
  { enabled = true, refetchInterval }: { enabled?: boolean; refetchInterval?: number } = {}
) {
  const query = { teamId, limit: 100, responseFormat: "detailed" as const };
  return useQuery({
    queryKey: [...resourcesKey, query],
    queryFn: () =>
      collectPages(async (cursor) => {
        const { data } = await mimoriiApi().client.GET("/resources", {
          params: { query: { ...query, cursor } },
        });
        return (
          data && {
            ...data,
            items: data.items.filter((item): item is Resource => "problems" in item),
          }
        );
      }),
    enabled,
    ...(refetchInterval ? { refetchInterval } : {}),
  });
}
