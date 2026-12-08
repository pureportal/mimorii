import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { collectPages, mimoriiApi } from "./client";

export const teamMembersKey = ["get", "/teams/{teamId}/members"] as const;
export const teamInvitationsKey = ["get", "/teams/{teamId}/invitations"] as const;

export function useTeamMembers(teamId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...teamMembersKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/teams/{teamId}/members", {
              params: { path: { teamId }, query: { limit: 100, cursor } },
            })
          ).data
      ),
    enabled,
  });
}

export function useTeamInvitations(teamId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...teamInvitationsKey, teamId],
    queryFn: () =>
      collectPages(
        async (cursor) =>
          (
            await mimoriiApi().client.GET("/teams/{teamId}/invitations", {
              params: { path: { teamId }, query: { limit: 100, cursor } },
            })
          ).data
      ),
    enabled,
  });
}

export async function uploadTeamLogo(teamId: string, logo: File): Promise<void> {
  const body = new FormData();
  body.set("logo", logo);
  await api(`/v1/teams/${encodeURIComponent(teamId)}/logo`, { method: "POST", body });
}
