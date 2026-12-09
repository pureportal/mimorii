import { useQuery } from "@tanstack/react-query";
import {
  collectPages,
  type ConnectedApp,
  type ConnectedAppsPage,
  type ConnectionScope,
  type ConnectionTrust,
} from "../api/client";
import { api } from "./api";

export const connectedAppsQueryKey = ["connected-apps"] as const;

export function useConnectedApps() {
  return useQuery({
    queryKey: connectedAppsQueryKey,
    queryFn: () =>
      collectPages((cursor) =>
        api<ConnectedAppsPage>(
          `/v1/connected-apps?${new URLSearchParams({ limit: "100", ...(cursor ? { cursor } : {}) })}`
        )
      ),
  });
}

export function revokeConnectedApp(app: ConnectedApp): Promise<void> {
  return api(`/v1/connected-apps/${app.id}`, { method: "DELETE" });
}

export function trustLine(trust: ConnectionTrust | null): string | null {
  if (!trust) return null;
  if (trust.kind === "verified") return trust.domain;
  if (trust.kind === "desktop") return "Desktop app on this device";
  return `Unverified app · ${trust.redirectHost}`;
}

export function scopeLabel(scopes: readonly ConnectionScope[]): string {
  return scopes.includes("mcp:write") ? "Read and write" : "Read only";
}
