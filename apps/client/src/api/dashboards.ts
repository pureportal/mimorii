import { fromSnakeDashboardItem, type DashboardItem } from "@mimorii/contracts";
import { useQuery } from "@tanstack/react-query";
import { collectPages, mimoriiApi, type Dashboard } from "./client";

export const dashboardsKey = ["get", "/dashboards"] as const;
export const dashboardKey = ["get", "/dashboards/{dashboardId}"] as const;

export type EditableDashboard = Omit<Dashboard, "items"> & { items: DashboardItem[] };

export function editableDashboard(dashboard: Dashboard): EditableDashboard {
  return { ...dashboard, items: dashboard.items.map(fromSnakeDashboardItem) };
}

export function useDashboards(teamId: string) {
  return useQuery({
    queryKey: [...dashboardsKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/dashboards", {
              params: { query: { teamId, limit: 100, cursor } },
            })
          ).data
      ),
  });
}

export function useDashboard(dashboardId: string | undefined) {
  return useQuery({
    queryKey: [...dashboardKey, dashboardId],
    queryFn: async () =>
      editableDashboard(
        (
          await mimoriiApi().client.GET("/dashboards/{dashboardId}", {
            params: { path: { dashboardId: dashboardId! } },
          })
        ).data!
      ),
    enabled: Boolean(dashboardId),
  });
}
