import { appKinds, fromSnakeCase } from "@mimorii/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { History, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { mimoriiApi, type Heartbeat, type HeartbeatWithToken } from "../api/client";
import { heartbeatsKey, useHeartbeats } from "../api/heartbeats";
import { HeartbeatCard } from "../components/heartbeat-card";
import { HeartbeatDialog } from "../components/heartbeat-dialog";
import { HeartbeatHistoryDialog } from "../components/heartbeat-history-dialog";
import { HeartbeatSecretDialog } from "../components/heartbeat-secret-dialog";
import { EmptyState, ErrorState, LoadingState } from "../components/page-state";
import { Button } from "../components/ui/button";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";
import { Select } from "../components/ui/input";
import { appRoutes } from "../lib/app-navigation";
import { useCreateIntent } from "../lib/create-intent";
import { useAuth } from "../lib/auth";
import { formatCount } from "../lib/format";
import { resourceOptionLabels } from "../lib/resource-option-labels";
import { useResources, resourcesKey } from "../api/resources";
import { overviewKey } from "../api/reports";

interface HeartbeatConfirmation {
  action: "rotate" | "delete";
  heartbeat: Heartbeat;
}

export function HeartbeatsPage() {
  const { activeTeam } = useAuth();
  const teamId = activeTeam!.id;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<Heartbeat | null>(null);
  const [historyHeartbeat, setHistoryHeartbeat] = useState<Heartbeat | null>(null);
  const [created, setCreated] = useState<HeartbeatWithToken | null>(null);
  const [confirmation, setConfirmation] = useState<HeartbeatConfirmation | null>(null);
  const resourceId = searchParams.get("resourceId") ?? "";
  const heartbeats = useHeartbeats(teamId, { refetchInterval: 30_000 });
  const resources = useResources(teamId);
  useCreateIntent(resources.isSuccess && activeTeam!.role !== "viewer", () => {
    if (!resources.data?.length) return;
    setSelected(null);
    setFormOpen(true);
  });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: heartbeatsKey }),
      queryClient.invalidateQueries({ queryKey: resourcesKey }),
      queryClient.invalidateQueries({ queryKey: [...overviewKey, teamId] }),
    ]);
  };
  const rotate = useMutation({
    mutationFn: async (heartbeatId: string) => {
      const { data } = await mimoriiApi().client.POST("/heartbeats/{heartbeatId}/rotate-token", {
        params: { path: { heartbeatId } },
      });
      return data!;
    },
    onSuccess: async (result) => {
      setCreated(result);
      await refresh();
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirmation(null),
  });
  const remove = useMutation({
    mutationFn: (heartbeatId: string) =>
      mimoriiApi().client.DELETE("/heartbeats/{heartbeatId}", {
        params: { path: { heartbeatId } },
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Heartbeat deleted");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirmation(null),
  });

  if (heartbeats.isLoading || resources.isLoading) return <LoadingState />;
  if (heartbeats.isLoadingError || resources.isLoadingError) {
    return (
      <ErrorState
        retry={() => {
          void heartbeats.refetch();
          void resources.refetch();
        }}
      />
    );
  }
  const filtered =
    heartbeats.data?.filter((heartbeat) => !resourceId || heartbeat.resourceId === resourceId) ??
    [];
  const resourceNames = resourceOptionLabels(resources.data ?? []);
  const resourceApps = new Map(
    (resources.data ?? []).map(
      (resource) => [resource.id, resource.app && fromSnakeCase(appKinds, resource.app)] as const
    )
  );
  const appFor = (resourceId: string | undefined) =>
    (resourceId ? resourceApps.get(resourceId) : null) ?? null;

  return (
    <div className="space-y-6">
      <div
        data-guide-page="heartbeats-toolbar"
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
      >
        <div className="flex flex-wrap items-center gap-3">
          <Select
            aria-label="Resource"
            value={resourceId}
            onChange={(event) => {
              const next = new URLSearchParams(searchParams);
              if (event.target.value) next.set("resourceId", event.target.value);
              else next.delete("resourceId");
              setSearchParams(next, { replace: true });
            }}
            className="h-9 w-48"
          >
            <option value="">All resources</option>
            {resources.data?.map((resource) => (
              <option key={resource.id} value={resource.id}>
                {resourceNames.get(resource.id)}
              </option>
            ))}
          </Select>
          <p className="text-sm text-muted">{formatCount(filtered.length, "monitor")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {resources.data?.length ? (
            <Button
              variant="coral"
              onClick={() => {
                setSelected(null);
                setFormOpen(true);
              }}
            >
              <Plus /> Add heartbeat
            </Button>
          ) : (
            <Button asChild variant="coral">
              <Link to={appRoutes.newResource}>
                <Plus /> Add resource
              </Link>
            </Button>
          )}
        </div>
      </div>

      {filtered.length ? (
        <div data-guide-page="heartbeats-list" className="grid gap-4">
          {filtered.map((heartbeat) => (
            <HeartbeatCard
              key={heartbeat.id}
              heartbeat={heartbeat}
              resourceName={resourceNames.get(heartbeat.resourceId) ?? heartbeat.resourceName}
              app={appFor(heartbeat.resourceId)}
              actions={
                <HeartbeatActions
                  heartbeat={heartbeat}
                  onHistory={() => setHistoryHeartbeat(heartbeat)}
                  onRotate={() => setConfirmation({ action: "rotate", heartbeat })}
                  onEdit={() => {
                    setSelected(heartbeat);
                    setFormOpen(true);
                  }}
                  onDelete={() => setConfirmation({ action: "delete", heartbeat })}
                />
              }
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title={resources.data?.length ? "No heartbeats" : "No resources"}
          illustration="empty"
        />
      )}

      <HeartbeatDialog
        key={selected?.id ?? "new"}
        open={formOpen}
        onOpenChange={setFormOpen}
        heartbeat={selected}
        resources={resources.data ?? []}
        defaultResourceId={resourceId}
        teamId={teamId}
        onSaved={async (result) => {
          if (result) setCreated(result);
          await refresh();
        }}
      />
      <ConfirmationDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
        title={
          confirmation?.action === "rotate"
            ? `Rotate the token for ${confirmation.heartbeat.title}?`
            : `Delete ${confirmation?.heartbeat.title ?? "heartbeat"}?`
        }
        confirmLabel={confirmation?.action === "rotate" ? "Rotate token" : "Delete heartbeat"}
        pending={rotate.isPending || remove.isPending}
        onConfirm={() => {
          if (!confirmation) return;
          if (confirmation.action === "rotate") rotate.mutate(confirmation.heartbeat.id);
          else remove.mutate(confirmation.heartbeat.id);
        }}
      />
      <HeartbeatSecretDialog
        created={created}
        app={appFor(created?.heartbeat.resourceId)}
        onClose={() => setCreated(null)}
      />
      <HeartbeatHistoryDialog
        app={appFor(historyHeartbeat?.resourceId)}
        heartbeat={historyHeartbeat}
        onClose={() => setHistoryHeartbeat(null)}
      />
    </div>
  );
}

function HeartbeatActions({
  heartbeat,
  onHistory,
  onRotate,
  onEdit,
  onDelete,
}: {
  heartbeat: Heartbeat;
  onHistory: () => void;
  onRotate: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`View ${heartbeat.title} history`}
        onClick={onHistory}
      >
        <History />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Rotate ${heartbeat.title} token`}
        onClick={onRotate}
      >
        <KeyRound />
      </Button>
      <Button variant="ghost" size="icon" aria-label={`Edit ${heartbeat.title}`} onClick={onEdit}>
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Delete ${heartbeat.title}`}
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </div>
  );
}
