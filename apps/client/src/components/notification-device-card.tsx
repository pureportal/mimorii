import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellOff, BellRing, MonitorSmartphone } from "lucide-react";
import { toast } from "sonner";
import type { PushCapabilities } from "../api/client";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import {
  devicePushState,
  disablePush,
  enablePush,
  openNotificationSettings,
} from "../lib/push-notifications";
import { StatusBadge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { SwapLabel } from "./ui/swap-label";

export function NotificationDeviceCard() {
  const queryClient = useQueryClient();
  const capabilities = useQuery({
    queryKey: ["notification-push"],
    queryFn: () => api<PushCapabilities>("/v1/push-endpoints/capabilities"),
  });
  const state = useQuery({
    queryKey: ["notification-device", capabilities.data],
    queryFn: () => devicePushState(capabilities.data!),
    enabled: Boolean(capabilities.data),
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notification-push"] }),
      queryClient.invalidateQueries({ queryKey: ["notification-device"] }),
    ]);
  const enable = useMutation({
    mutationFn: () => enablePush(capabilities.data!),
    onSuccess: async () => {
      await refresh();
      toast.success("Notifications enabled");
    },
    onError: (error) => toast.error(error.message),
  });
  const disable = useMutation({
    mutationFn: () => disablePush(),
    onSuccess: async () => {
      await refresh();
      toast.success("Notifications disabled");
    },
    onError: (error) => toast.error(error.message),
  });

  const loading = capabilities.isLoading || state.isLoading;
  const current = state.data;
  const blocked = !current?.supported
    ? "Notifications unavailable"
    : !current.available
      ? "Push is not configured"
      : current.permission === "denied"
        ? "Blocked in device settings"
        : null;
  const status = blocked ?? (current?.registration === "invalid" ? "Registration expired" : null);
  const openSettings = current?.platform === "android" && current.permission === "denied";

  return (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
      <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
        <MonitorSmartphone className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="font-display font-bold">This device</h3>
          <StatusBadge
            status={current?.enabled ? "operational" : "paused"}
            className={cn(loading && "invisible")}
          >
            {current?.enabled ? "Enabled" : "Disabled"}
          </StatusBadge>
        </div>
        <p className="mt-1 min-h-lh text-sm text-muted">{loading ? null : status}</p>
      </div>
      {openSettings ? (
        <Button variant="outline" onClick={() => void openNotificationSettings()}>
          Open settings
        </Button>
      ) : (
        <Button
          variant="outline"
          className={cn(loading && "invisible")}
          onClick={() => (current?.enabled ? disable.mutate() : enable.mutate())}
          disabled={Boolean(blocked) || enable.isPending || disable.isPending}
        >
          <SwapLabel
            value={current?.enabled ? "disable" : "enable"}
            options={{
              enable: (
                <>
                  <BellRing /> Enable
                </>
              ),
              disable: (
                <>
                  <BellOff /> Disable
                </>
              ),
            }}
          />
        </Button>
      )}
    </Card>
  );
}
