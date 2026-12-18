import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import type { AuthorizationDecision, AuthorizationRequest, ConnectionScope } from "../api/client";
import { Brand } from "../components/brand";
import { LoadingState } from "../components/page-state";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { FieldError } from "../components/ui/field";
import { Switch } from "../components/ui/switch";
import { api, jsonBody } from "../lib/api";
import { useAuth } from "../lib/auth";
import { trustLine } from "../lib/connections";

const scopeLabels: Record<ConnectionScope, string> = {
  "mcp:read": "View monitoring data",
  "mcp:write": "Change monitoring data",
  "mcp:execute": "Send data outside Mimorii",
};

export function OAuthConsentPage() {
  const { session, profileReady } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const requestId = params.get("request") ?? "";

  if (!profileReady) return <LoadingState />;
  if (!session) {
    return (
      <Navigate
        to={`/sign-in?returnTo=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
        replace
      />
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-5 py-10">
      <div className="w-full max-w-md">
        <Brand className="mb-6 justify-center" />
        <Card className="p-6 sm:p-8">
          <Consent requestId={requestId} />
        </Card>
      </div>
    </main>
  );
}

function Consent({ requestId }: { requestId: string }) {
  const request = useQuery({
    queryKey: ["authorization-request", requestId],
    queryFn: () =>
      api<AuthorizationRequest>(`/v1/authorization-requests/${encodeURIComponent(requestId)}`),
    enabled: Boolean(requestId),
    retry: false,
  });
  const redirect = request.data?.status === "redirect" ? request.data.location : null;

  useEffect(() => {
    if (redirect) window.location.replace(redirect);
  }, [redirect]);

  if (!requestId) return <Failure message="The authorization request is missing." />;
  if (request.isError) return <Failure message={request.error.message} />;
  if (!request.data) return <LoadingState />;
  if (request.data.status === "invalid") return <Failure message={request.data.message} />;
  if (request.data.status === "redirect") return <LoadingState />;
  return <Decision requestId={requestId} request={request.data} />;
}

function Decision({
  requestId,
  request,
}: {
  requestId: string;
  request: Extract<AuthorizationRequest, { status: "ready" }>;
}) {
  const firstParty = request.purpose === "first_party";
  const [granted, setGranted] = useState<ReadonlySet<ConnectionScope>>(
    () => new Set(request.scopes)
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(decision: "allow" | "deny") {
    setBusy(true);
    setError("");
    try {
      const result = await api<AuthorizationDecision>(
        `/v1/authorization-requests/${encodeURIComponent(requestId)}/decide`,
        {
          method: "POST",
          ...jsonBody(firstParty ? { decision } : { decision, scopes: [...granted] }),
        }
      );
      window.location.replace(result.location);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authorization request failed");
      setBusy(false);
    }
  }

  function toggle(scope: ConnectionScope, enabled: boolean) {
    setGranted((current) => {
      const next = new Set(current);
      if (enabled) next.add(scope);
      else next.delete(scope);
      return next;
    });
  }

  return (
    <>
      <div className="flex items-start gap-3">
        {request.logoUri ? (
          <img src={request.logoUri} alt="" className="size-10 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
            <ShieldCheck />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-black tracking-tight">
            {firstParty ? "Sign in to" : "Connect"} {request.clientName}
          </h1>
          <p className="mt-1 break-all text-sm text-muted">
            {firstParty ? "App on this device" : trustLine(request.trust)}
          </p>
        </div>
      </div>
      {firstParty ? null : (
        <ul className="mt-6 grid gap-3 text-sm">
          {request.scopes.map((scope) => (
            <li key={scope}>
              <label className="flex items-center justify-between gap-3 font-medium">
                {scopeLabels[scope]}
                <Switch
                  checked={scope === "mcp:read" || granted.has(scope)}
                  disabled={scope === "mcp:read" || busy}
                  onCheckedChange={(enabled) => toggle(scope, enabled)}
                />
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5">
        <FieldError>{error}</FieldError>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button type="button" variant="outline" disabled={busy} onClick={() => decide("deny")}>
          {firstParty ? "Cancel" : "Deny"}
        </Button>
        <Button type="button" variant="coral" disabled={busy} onClick={() => decide("allow")}>
          {firstParty ? "Sign in" : "Allow"}
        </Button>
      </div>
    </>
  );
}

function Failure({ message }: { message: string }) {
  return (
    <div>
      <h1 className="font-display text-2xl font-black tracking-tight">Authorization failed</h1>
      <div className="mt-4">
        <FieldError>{message}</FieldError>
      </div>
    </div>
  );
}
