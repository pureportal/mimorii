import { logRetentionDayOptions } from "@mimorii/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, Plug, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import { LogSourceDialog } from "../components/logs/log-source-dialog";
import { LogSourceConnectDialog } from "../components/logs/log-source-connect-dialog";
import { EmptyState, ErrorState, LoadingState } from "../components/page-state";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";
import { Select } from "../components/ui/input";
import { appRoutes } from "../lib/app-navigation";
import { useAuth } from "../lib/auth";
import { formatBytes, formatCount, formatRelative } from "../lib/format";
import { mimoriiApi, type LogSource } from "../api/client";
import { logSettingsKey, logSourcesKey, useLogSettings, useLogSources } from "../api/logs";

type RetentionDays = (typeof logRetentionDayOptions)[number];

type SourceConfirmation = { action: "rotate" | "delete"; source: LogSource };

interface ConnectState {
  source: LogSource;
  token: string | null;
}

export function LogSourcesPage() {
  const { activeTeam } = useAuth();
  const team = activeTeam!;
  const teamId = team.id;
  const canManage = team.role === "owner" || team.role === "admin";
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<{ source: LogSource | null } | null>(null);
  const [connect, setConnect] = useState<ConnectState | null>(null);
  const [confirmation, setConfirmation] = useState<SourceConfirmation | null>(null);
  const [pendingRetention, setPendingRetention] = useState<RetentionDays | null>(null);
  const sources = useLogSources(teamId, { enabled: canManage, refetchInterval: 30_000 });
  const settings = useLogSettings(teamId, { enabled: canManage });
  const refresh = () => queryClient.invalidateQueries({ queryKey: [...logSourcesKey, teamId] });
  const rotate = useMutation({
    mutationFn: async (source: LogSource) =>
      (
        await mimoriiApi().client.POST("/log-sources/{logSourceId}/rotate-token", {
          params: { path: { logSourceId: source.id } },
        })
      ).data!,
    onSuccess: async (created) => {
      setConnect({ source: created.logSource, token: created.token });
      await refresh();
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirmation(null),
  });
  const remove = useMutation({
    mutationFn: (source: LogSource) =>
      mimoriiApi().client.DELETE("/log-sources/{logSourceId}", {
        params: { path: { logSourceId: source.id } },
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Source deleted");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirmation(null),
  });
  const retention = useMutation({
    mutationFn: async (retentionDays: RetentionDays) =>
      (
        await mimoriiApi().client.PUT("/teams/{teamId}/log-settings", {
          params: { path: { teamId } },
          body: { retentionDays },
        })
      ).data!,
    onSuccess: (updated) => {
      queryClient.setQueryData([...logSettingsKey, teamId], updated);
      toast.success("Retention saved");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setPendingRetention(null),
  });

  if (!canManage) return <Navigate to={appRoutes.logs} replace />;
  if (sources.isLoading || settings.isLoading) return <LoadingState />;
  if (sources.isLoadingError || settings.isLoadingError) {
    return (
      <ErrorState
        retry={() => {
          void sources.refetch();
          void settings.refetch();
        }}
      />
    );
  }
  const list = sources.data!;
  const { retentionDays: currentRetention, endpoints } = settings.data!;

  function changeRetention(days: RetentionDays) {
    if (days < currentRetention) setPendingRetention(days);
    else retention.mutate(days);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted">{formatCount(list.length, "source")}</p>
          <label className="flex items-center gap-2 text-sm font-medium">
            Retention
            <Select
              value={currentRetention}
              disabled={retention.isPending}
              onChange={(event) =>
                changeRetention(logRetentionDayOptions[event.target.selectedIndex]!)
              }
              className="h-9 w-32"
            >
              {logRetentionDayOptions.map((days) => (
                <option key={days} value={days}>
                  {formatCount(days, "day")}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <Button variant="coral" onClick={() => setEditor({ source: null })}>
          <Plus /> Add source
        </Button>
      </div>

      {list.length ? (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-y divide-line">
              {list.map((source) => (
                <li
                  key={source.id}
                  className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_15rem_auto] md:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{source.title}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-ink/6 px-1.5 py-0.5 font-mono text-[11px] text-muted">
                        {source.tokenPrefix}…
                      </span>
                      {Object.entries(source.labels).map(([name, value]) => (
                        <span
                          key={name}
                          className="rounded-md border border-lavender/30 bg-lavender-soft px-1.5 py-0.5 font-mono text-[11px] text-violet-strong"
                        >
                          {name}={value}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-1 text-xs text-muted">
                    <p>
                      {source.lastReceivedAt
                        ? `Received ${formatRelative(source.lastReceivedAt)}`
                        : "Nothing received yet"}
                    </p>
                    {source.accepted24h || source.rejected24h ? (
                      <p>
                        {source.accepted24h.toLocaleString()} in 24 h
                        {source.rejected24h ? (
                          <span className="text-warning-strong">
                            {" "}
                            · {source.rejected24h.toLocaleString()} rejected
                          </span>
                        ) : null}{" "}
                        · {formatBytes(source.bytes24h)}
                      </p>
                    ) : null}
                    {source.lastError && source.lastErrorAt ? (
                      <p className="line-clamp-2 text-warning-strong" title={source.lastError}>
                        {source.lastError}
                        <span className="text-muted"> · {formatRelative(source.lastErrorAt)}</span>
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setConnect({ source, token: null })}
                    >
                      <Plug /> Connect
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Edit ${source.title}`}
                      onClick={() => setEditor({ source })}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Rotate token for ${source.title}`}
                      onClick={() => setConfirmation({ action: "rotate", source })}
                    >
                      <KeyRound />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${source.title}`}
                      onClick={() => setConfirmation({ action: "delete", source })}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : (
        <EmptyState title="No sources" illustration="empty" />
      )}

      {editor ? (
        <LogSourceDialog
          key={editor.source?.id ?? "new"}
          teamId={teamId}
          source={editor.source}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          onSaved={async (created) => {
            setEditor(null);
            if (created) setConnect({ source: created.logSource, token: created.token });
            await refresh();
          }}
        />
      ) : null}
      {connect ? (
        <LogSourceConnectDialog
          teamId={teamId}
          source={connect.source}
          token={connect.token}
          endpoints={endpoints}
          onOpenChange={(open) => {
            if (!open) setConnect(null);
          }}
        />
      ) : null}
      <ConfirmationDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
        title={
          confirmation?.action === "rotate"
            ? `Rotate the token for ${confirmation.source.title}?`
            : `Delete ${confirmation?.source.title ?? "source"}?`
        }
        description={
          confirmation?.action === "rotate"
            ? "The current token stops working immediately."
            : "Senders using its token are rejected. Stored logs stay until retention removes them."
        }
        confirmLabel={confirmation?.action === "rotate" ? "Rotate token" : "Delete source"}
        pending={rotate.isPending || remove.isPending}
        onConfirm={() => {
          if (!confirmation) return;
          if (confirmation.action === "rotate") rotate.mutate(confirmation.source);
          else remove.mutate(confirmation.source);
        }}
      />
      <ConfirmationDialog
        open={pendingRetention !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRetention(null);
        }}
        title={`Keep logs for ${formatCount(pendingRetention ?? 0, "day")}?`}
        description={`Logs older than ${formatCount(pendingRetention ?? 0, "day")} are deleted.`}
        confirmLabel="Reduce retention"
        pending={retention.isPending}
        onConfirm={() => {
          if (pendingRetention !== null) retention.mutate(pendingRetention);
        }}
      />
    </div>
  );
}
