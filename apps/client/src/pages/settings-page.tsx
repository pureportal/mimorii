import { SecuritySettings } from "@pureportal/auth-react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, KeyRound, ServerCog, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AccessTokensCard } from "../components/access-tokens-card";
import { ConnectedAppsCard } from "../components/connected-apps-card";
import { KitAuth } from "../components/kit-auth";
import { NotificationDeviceCard } from "../components/notification-device-card";
import { PersonalDataCard } from "../components/personal-data-card";
import { PrivacySettingsButton } from "../components/privacy-controls";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { Field, FieldError, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { WebhooksCard } from "../components/webhooks-card";
import { api, getServerUrl, jsonBody, setServerUrl } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useOperatorLegal } from "../lib/operator-legal";
import { applicationRuntime } from "../lib/runtime";

export function SettingsPage() {
  const { session, refreshIdentity, logout } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const legal = useOperatorLegal();
  const androidClient = applicationRuntime === "android-client";
  const [name, setName] = useState(session!.user.name);
  const [profileError, setProfileError] = useState("");
  const [server, setServer] = useState(getServerUrl());
  const [serverError, setServerError] = useState("");

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setProfileError("");
    try {
      await api("/v1/me", { method: "PATCH", ...jsonBody({ name }) });
      await refreshIdentity();
      toast.success("Profile updated");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Profile could not be updated");
    }
  }

  function changeServer(event: FormEvent) {
    event.preventDefault();
    setServerError("");
    try {
      setServerUrl(server);
      void logout();
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Server URL is invalid");
    }
  }

  const docsUrl = new URL(getServerUrl());
  docsUrl.pathname = "/docs";
  const noticesUrl = new URL(getServerUrl());
  noticesUrl.pathname = "/THIRD_PARTY_NOTICES.md";

  return (
    <div data-guide-page="account-settings" className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
              <UserRound />
            </span>
            <h2 className="font-display font-bold">Profile</h2>
          </div>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4" onSubmit={saveProfile}>
            <Field>
              <FieldLabel htmlFor="settings-name">Name</FieldLabel>
              <Input
                id="settings-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="settings-email">Email</FieldLabel>
              <Input id="settings-email" value={session!.user.email ?? ""} disabled />
            </Field>
            <FieldError>{profileError}</FieldError>
            <Button type="submit" variant="coral" className="justify-self-end">
              Save profile
            </Button>
          </form>
        </CardContent>
      </Card>

      <AccessTokensCard />

      <ConnectedAppsCard />

      <WebhooksCard />

      <NotificationDeviceCard />

      {androidClient ? null : (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-coral/14 text-danger">
                <KeyRound />
              </span>
              <h2 className="font-display font-bold">Security</h2>
            </div>
          </CardHeader>
          <CardContent>
            <KitAuth mode="dark">
              <SecuritySettings
                deleteConsequences={["Teams where you are the only member are deleted."]}
                deletionBlocked={(reason) => reason}
                onSignedOut={(switchedTo) => {
                  queryClient.clear();
                  if (switchedTo) {
                    void refreshIdentity();
                    return;
                  }
                  void refreshIdentity().then(() => navigate("/sign-in", { replace: true }));
                }}
              />
            </KitAuth>
          </CardContent>
        </Card>
      )}

      <PersonalDataCard />

      {androidClient ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-mint/20 text-success-strong">
                <ServerCog />
              </span>
              <h2 className="font-display font-bold">Server</h2>
            </div>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4" onSubmit={changeServer}>
              <Field>
                <FieldLabel htmlFor="settings-server">Server URL</FieldLabel>
                <Input
                  id="settings-server"
                  type="url"
                  value={server}
                  onChange={(event) => setServer(event.target.value)}
                  required
                />
              </Field>
              <FieldError>{serverError}</FieldError>
              <Button type="submit" variant="outline" className="justify-self-end">
                Save & sign out
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="font-display font-bold">Mimorii</h2>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4">
            <div className="flex items-center justify-between rounded-xl bg-ink/[.035] p-4 text-sm">
              <span className="text-muted">Version</span>
              <span className="font-mono font-semibold">{MIMORII_VERSION}</span>
            </div>
            <nav
              aria-label="Legal"
              className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-violet-strong"
            >
              {legal ? (
                <>
                  <a href={legal.privacy} target="_blank" rel="noreferrer">
                    Privacy
                  </a>
                  <a href={legal.terms} target="_blank" rel="noreferrer">
                    Terms
                  </a>
                  <a href={legal.imprint} target="_blank" rel="noreferrer">
                    Imprint
                  </a>
                </>
              ) : null}
              <a href={noticesUrl.toString()} target="_blank" rel="noreferrer">
                Third-party notices
              </a>
              <a href={docsUrl.toString()} target="_blank" rel="noreferrer">
                API docs <ExternalLink className="inline size-3.5" />
              </a>
            </nav>
            <PrivacySettingsButton variant="outline" className="justify-self-start">
              Privacy settings
            </PrivacySettingsButton>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
