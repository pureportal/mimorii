import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ErrorState, LoadingState } from "../page-state";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader } from "../ui/card";
import { FieldError } from "../ui/field";
import type { PlatformSettings } from "../../api/client";
import { api, jsonBody } from "../../lib/api";

export function AdminSettings() {
  const settings = useQuery({
    queryKey: ["global-admin", "settings"],
    queryFn: () => api<PlatformSettings>("/v1/platform-settings"),
  });
  if (settings.isLoading) return <LoadingState />;
  if (settings.isError) return <ErrorState retry={() => void settings.refetch()} />;
  return <SettingsForm key={settings.data!.revision} settings={settings.data!} />;
}

function SettingsForm({ settings }: { settings: PlatformSettings }) {
  const queryClient = useQueryClient();
  const [registrationEnabled, setRegistrationEnabled] = useState(settings.registrationEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const updated = await api<PlatformSettings>("/v1/platform-settings", {
        method: "PATCH",
        ...jsonBody({
          registrationEnabled,
          expectedRevision: settings.revision,
        }),
      });
      queryClient.setQueryData(["global-admin", "settings"], updated);
      toast.success("Settings saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Settings could not be saved");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h3 className="font-display font-bold">Settings</h3>
      </CardHeader>
      <CardContent>
        <form className="grid max-w-xl gap-5" onSubmit={submit}>
          <label className="flex items-center justify-between gap-4 rounded-xl border border-line p-4">
            <span className="text-sm font-semibold">Registration</span>
            <input
              type="checkbox"
              checked={registrationEnabled}
              onChange={(event) => setRegistrationEnabled(event.target.checked)}
              className="size-5 accent-[var(--color-coral)]"
            />
          </label>
          <FieldError>{error}</FieldError>
          <Button type="submit" variant="coral" className="justify-self-start" disabled={busy}>
            Save settings
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
