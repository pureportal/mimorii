import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "../page-state";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader } from "../ui/card";
import { ConfirmationDialog } from "../ui/confirmation-dialog";
import { Field, FieldError, FieldLabel } from "../ui/field";
import { Input, Select } from "../ui/input";
import type { SignInProvider } from "../../api/client";
import { api, jsonBody } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useStepUpGuard } from "../../lib/use-step-up-guard";

const PROVIDER_KEY = ["global-admin", "sign-in-provider"] as const;

const templates: { value: SignInProvider["template"]; label: string }[] = [
  { value: "entra", label: "Microsoft Entra ID" },
  { value: "google_workspace", label: "Google Workspace" },
  { value: "okta", label: "Okta" },
  { value: "keycloak", label: "Keycloak" },
  { value: "authentik", label: "authentik" },
  { value: "generic", label: "OpenID Connect" },
];

const emptyProvider: SignInProvider = {
  template: "generic",
  issuer: "",
  clientId: "",
  createsAccounts: false,
};

export function SignInProviderCard() {
  const provider = useQuery({
    queryKey: PROVIDER_KEY,
    queryFn: () => api<{ provider: SignInProvider | null }>("/v1/sign-in-settings"),
  });
  if (provider.isLoading) return <LoadingState />;
  if (provider.isLoadingError) return <ErrorState retry={() => void provider.refetch()} />;
  const current = provider.data!.provider;
  return <ProviderForm key={JSON.stringify(current)} current={current} />;
}

function ProviderForm({ current }: { current: SignInProvider | null }) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { guarded, dialog } = useStepUpGuard(session?.user.email);
  const [form, setForm] = useState<SignInProvider>(current ?? emptyProvider);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const secretRequired = !current || current.template !== form.template;

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError("");
    try {
      await guarded(action);
      await queryClient.invalidateQueries({ queryKey: PROVIDER_KEY });
      toast.success(done);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The sign-in provider could not be saved");
    } finally {
      setBusy(false);
      setRemoveOpen(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(
      () =>
        api("/v1/sign-in-settings", {
          method: "PUT",
          ...jsonBody({
            ...form,
            issuer: form.issuer.trim(),
            clientId: form.clientId.trim(),
            clientSecret: secret || null,
          }),
        }),
      "Sign-in provider saved"
    );
  }

  return (
    <Card>
      <CardHeader>
        <h3 className="font-display font-bold">Sign-in provider</h3>
      </CardHeader>
      <CardContent>
        <form className="grid max-w-xl gap-5" onSubmit={save}>
          <Field>
            <FieldLabel htmlFor="sign-in-provider">Provider</FieldLabel>
            <Select
              id="sign-in-provider"
              value={form.template}
              onChange={(event) =>
                setForm({ ...form, template: event.target.value as SignInProvider["template"] })
              }
            >
              {templates.map((template) => (
                <option key={template.value} value={template.value}>
                  {template.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="sign-in-issuer">Issuer URL</FieldLabel>
            <Input
              id="sign-in-issuer"
              type="url"
              value={form.issuer}
              onChange={(event) => setForm({ ...form, issuer: event.target.value })}
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="sign-in-client-id">Client ID</FieldLabel>
            <Input
              id="sign-in-client-id"
              value={form.clientId}
              onChange={(event) => setForm({ ...form, clientId: event.target.value })}
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="sign-in-client-secret">Client secret</FieldLabel>
            <Input
              id="sign-in-client-secret"
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              placeholder={secretRequired ? undefined : "••••••••"}
              required={secretRequired}
            />
          </Field>
          <label className="flex items-center justify-between gap-4 rounded-xl border border-line p-4">
            <span className="text-sm font-semibold">Create accounts</span>
            <input
              type="checkbox"
              checked={form.createsAccounts}
              onChange={(event) => setForm({ ...form, createsAccounts: event.target.checked })}
              className="size-5 accent-[var(--color-coral)]"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="submit" variant="coral" disabled={busy}>
              Save provider
            </Button>
            <FieldError
              role="alert"
              className="order-first min-h-[3lh] basis-full sm:order-none sm:min-h-[2lh] sm:flex-1 sm:basis-0"
            >
              {error}
            </FieldError>
            {current ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setRemoveOpen(true)}
              >
                Remove
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
      <ConfirmationDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title="Remove the sign-in provider?"
        description="People who only sign in through it lose access until they add another method."
        confirmLabel="Remove provider"
        pending={busy}
        onConfirm={() =>
          void run(
            () => api("/v1/sign-in-settings", { method: "DELETE" }),
            "Sign-in provider removed"
          )
        }
      />
      {dialog}
    </Card>
  );
}
