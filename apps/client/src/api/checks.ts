import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi, type Check } from "./client";

const HISTORY_LIMIT = 500;

export function useChecks(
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
    queryKey: ["get", "/checks", query],
    queryFn: () =>
      collectPages(async (cursor) => {
        const { data } = await mimoriiApi().client.GET("/checks", {
          params: { query: { ...query, cursor } },
        });
        return (
          data && { ...data, items: data.items.filter((item): item is Check => "config" in item) }
        );
      }),
    ...(refetchInterval ? { refetchInterval } : {}),
  });
}

export function useCheckHistory(
  checkId: string | null | undefined,
  { enabled = true, refetchInterval }: { enabled?: boolean; refetchInterval?: number | false } = {}
) {
  return useQuery({
    queryKey: ["get", "/checks/{checkId}/history", checkId],
    queryFn: () =>
      collectPages(async (cursor) => {
        const { data } = await mimoriiApi().client.GET("/checks/{checkId}/history", {
          params: { path: { checkId: checkId! }, query: { limit: 100, cursor } },
        });
        return data;
      }, HISTORY_LIMIT),
    enabled: enabled && Boolean(checkId),
    ...(refetchInterval === undefined ? {} : { refetchInterval }),
  });
}
