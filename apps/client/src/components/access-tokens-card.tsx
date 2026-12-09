import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { ConnectedApp, CreatedAccessToken } from "../api/client";
import { api, jsonBody } from "../lib/api";
import {
  connectedAppsQueryKey,
  revokeConnectedApp,
  scopeLabel,
  useConnectedApps,
} from "../lib/connections";
import { formatRelative } from "../lib/format";
import { ErrorState, LoadingState } from "./page-state";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";
import { ConfirmationDialog } from "./ui/confirmation-dialog";
import { Dialog, DialogContent, DialogHeader } from "./ui/dialog";
import { Field, FieldLabel } from "./ui/field";
import { Input, Select } from "./ui/input";
import { Switch } from "./ui/switch";

const DAY_MS = 86_400_000;

export function AccessTokensCard() {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [created, setCreated] = useState<CreatedAccessToken | null>(null);
  const [revoking, setRevoking] = useState<ConnectedApp | null>(null);
  const connections = useConnectedApps();
  const tokens = connections.data?.filter((app) => app.kind === "personal_access_token");
  const revoke = useMutation({
    mutationFn: revokeConnectedApp,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: connectedAppsQueryKey });
      toast.success("Token revoked");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setRevoking(null),
  });

  async function showCreated(token: CreatedAccessToken) {
    setFormOpen(false);
    setCreated(token);
    await queryClient.invalidateQueries({ queryKey: connectedAppsQueryKey });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
              <KeyRound />
            </span>
            <h2 className="font-display font-bold">Access tokens</h2>
          </div>
          <Button variant="outline" size="sm" onClick={() => setFormOpen(true)}>
            <Plus /> Create
          </Button>
        </CardHeader>
        <CardContent>
          {connections.isLoading ? <LoadingState /> : null}
          {connections.isError ? <ErrorState retry={() => void connections.refetch()} /> : null}
          {tokens?.length ? (
            <div className="divide-y divide-line rounded-xl border border-line">
              {tokens.map((token) => (
                <div key={token.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{token.name}</p>
                    <p className="mt-1 text-xs text-muted">
                      {scopeLabel(token.scopes)} · Used {formatRelative(token.lastUsedAt)} · Expires{" "}
                      {formatRelative(token.expiresAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Revoke ${token.name}`}
                    onClick={() => setRevoking(token)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          ) : connections.isSuccess ? (
            <div className="grid h-24 place-items-center text-sm text-muted">No access tokens</div>
          ) : null}
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={Boolean(revoking)}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title={`Revoke ${revoking?.name ?? "token"}?`}
        confirmLabel="Revoke token"
        pending={revoke.isPending}
        onConfirm={() => {
          if (revoking) revoke.mutate(revoking);
        }}
      />

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader title="Create access token" />
          <AccessTokenForm onCreated={showCreated} />
        </DialogContent>
      </Dialog>

      <CreatedTokenDialog token={created} onClose={() => setCreated(null)} />
    </>
  );
}

function AccessTokenForm({ onCreated }: { onCreated: (token: CreatedAccessToken) => void }) {
  const [write, setWrite] = useState(false);
  const [pending, setPending] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    try {
      onCreated(
        await api<CreatedAccessToken>("/v1/access-tokens", {
          method: "POST",
          ...jsonBody({
            name: form.get("name"),
            scopes: write ? ["mcp:read", "mcp:write"] : ["mcp:read"],
            expiresAt: new Date(Date.now() + Number(form.get("expiresInDays")) * DAY_MS),
          }),
        })
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Token could not be created");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={create}>
      <Field>
        <FieldLabel htmlFor="access-token-name">Name</FieldLabel>
        <Input id="access-token-name" name="name" required maxLength={100} />
      </Field>
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        Write access
        <Switch checked={write} onCheckedChange={setWrite} />
      </label>
      <Field>
        <FieldLabel htmlFor="access-token-expiry">Expires</FieldLabel>
        <Select id="access-token-expiry" name="expiresInDays" defaultValue="90">
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="365">1 year</option>
        </Select>
      </Field>
      <Button type="submit" disabled={pending}>
        <KeyRound /> Create token
      </Button>
    </form>
  );
}

function CreatedTokenDialog({
  token,
  onClose,
}: {
  token: CreatedAccessToken | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  function close() {
    setCopied(false);
    onClose();
  }

  return (
    <Dialog
      open={Boolean(token)}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader title="Access token">Copy this token now. It is shown once.</DialogHeader>
        <div className="flex gap-2">
          <Input value={token?.token ?? ""} readOnly className="font-mono" />
          <Button
            variant="outline"
            size="icon"
            aria-label="Copy access token"
            onClick={async () => {
              if (!token) return;
              try {
                await navigator.clipboard.writeText(token.token);
                setCopied(true);
              } catch {
                toast.error("Token could not be copied");
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
        <Button onClick={close}>Done</Button>
      </DialogContent>
    </Dialog>
  );
}
