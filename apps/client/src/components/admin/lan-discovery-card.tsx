import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "../page-state";
import { Card, CardContent, CardHeader } from "../ui/card";
import { Switch } from "../ui/switch";
import type { LanDiscovery } from "../../api/client";
import { api, jsonBody } from "../../lib/api";

const LAN_DISCOVERY_KEY = ["global-admin", "lan-discovery"] as const;

export function LanDiscoveryCard() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const settings = useQuery({
    queryKey: LAN_DISCOVERY_KEY,
    queryFn: () => api<LanDiscovery>("/v1/lan-discovery-settings"),
  });
  if (settings.isLoading) return <LoadingState />;
  if (settings.isLoadingError) return <ErrorState retry={() => void settings.refetch()} />;

  async function save(enabled: boolean) {
    setPending(true);
    try {
      const saved = await api<LanDiscovery>("/v1/lan-discovery-settings", {
        method: "PUT",
        ...jsonBody({ enabled }),
      });
      queryClient.setQueryData(LAN_DISCOVERY_KEY, saved);
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Local network discovery could not be changed"
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h3 className="font-display font-bold">Local network</h3>
      </CardHeader>
      <CardContent>
        <label className="flex max-w-xl items-center justify-between gap-3 text-sm font-medium">
          Announce MCP server
          <Switch
            checked={settings.data!.enabled}
            disabled={pending}
            onCheckedChange={(enabled) => void save(enabled)}
          />
        </label>
      </CardContent>
    </Card>
  );
}
