import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plug, Unplug } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import type { ConnectedApp, ConnectedAppToolCallsPage } from "../api/client";
import { api } from "../lib/api";
import {
  connectedAppsQueryKey,
  revokeConnectedApp,
  scopeLabel,
  trustLine,
  useConnectedApps,
} from "../lib/connections";
import { formatCount, formatRelative } from "../lib/format";
import { cn } from "../lib/cn";
import { ErrorState, LoadingState } from "./page-state";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";
import { ConfirmationDialog } from "./ui/confirmation-dialog";
import { Dialog, DialogContent, DialogHeader } from "./ui/dialog";

export function ConnectedAppsCard() {
  const queryClient = useQueryClient();
  const [revoking, setRevoking] = useState<ConnectedApp | null>(null);
  const [inspecting, setInspecting] = useState<ConnectedApp | null>(null);
  const connections = useConnectedApps();
  const [searchParams] = useSearchParams();
  const linkedId = searchParams.get("app");
  const revoke = useMutation({
    mutationFn: revokeConnectedApp,
    onSuccess: async (_, app) => {
      await queryClient.invalidateQueries({ queryKey: connectedAppsQueryKey });
      toast.success(`${app.name} revoked`);
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setRevoking(null),
  });

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-mint/20 text-success-strong">
              <Plug />
            </span>
            <h2 className="font-display font-bold">Connected apps</h2>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/settings/connect-agent">Connect</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {connections.isLoading ? <LoadingState /> : null}
          {connections.isLoadingError ? (
            <ErrorState retry={() => void connections.refetch()} />
          ) : null}
          {connections.data?.length ? (
            <div className="divide-y divide-line rounded-xl border border-line">
              {connections.data.map((app) => (
                <div
                  key={app.id}
                  ref={app.id === linkedId ? scrollIntoView : undefined}
                  className={cn("flex items-center gap-3 p-4", app.id === linkedId && "bg-mint/10")}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => setInspecting(app)}
                  >
                    <p className="truncate font-semibold">{app.name}</p>
                    <p className="mt-1 truncate text-xs text-muted">
                      {trustLine(app.trust) ?? "Access token"}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {scopeLabel(app.scopes)} · Created {formatRelative(app.createdAt)} · Used{" "}
                      {formatRelative(app.lastUsedAt)} · {formatCount(app.toolCalls, "tool call")}
                    </p>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Revoke ${app.name}`}
                    onClick={() => setRevoking(app)}
                  >
                    <Unplug />
                  </Button>
                </div>
              ))}
            </div>
          ) : connections.isSuccess ? (
            <div className="grid h-24 place-items-center text-sm text-muted">No connected apps</div>
          ) : null}
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={Boolean(revoking)}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title={`Revoke ${revoking?.name ?? "app"}?`}
        description="It loses access immediately."
        confirmLabel="Revoke"
        pending={revoke.isPending}
        onConfirm={() => {
          if (revoking) revoke.mutate(revoking);
        }}
      />

      <Dialog
        open={Boolean(inspecting)}
        onOpenChange={(open) => {
          if (!open) setInspecting(null);
        }}
      >
        <DialogContent>
          <DialogHeader title={inspecting?.name ?? "Tool calls"} />
          {inspecting ? <ToolCalls app={inspecting} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function scrollIntoView(node: HTMLElement | null) {
  node?.scrollIntoView({ block: "center" });
}

function ToolCalls({ app }: { app: ConnectedApp }) {
  const calls = useQuery({
    queryKey: [...connectedAppsQueryKey, app.id, "tool-calls"],
    queryFn: () =>
      api<ConnectedAppToolCallsPage>(`/v1/connected-apps/${app.id}/tool-calls?limit=50`),
  });
  if (calls.isLoading) return <LoadingState />;
  if (calls.isLoadingError) return <ErrorState retry={() => void calls.refetch()} />;
  if (!calls.data?.items.length)
    return <div className="grid h-24 place-items-center text-sm text-muted">No tool calls</div>;
  return (
    <ul className="grid max-h-96 divide-y divide-line overflow-y-auto rounded-xl border border-line">
      {calls.data.items.map((call) => (
        <li key={call.requestId} className="flex items-center gap-3 p-3 text-sm">
          <span className="min-w-0 flex-1 truncate font-mono">{call.tool}</span>
          <span className="text-xs text-muted">{call.write ? "Write" : "Read"}</span>
          <span className="text-xs text-muted">{formatRelative(call.at)}</span>
        </li>
      ))}
    </ul>
  );
}
