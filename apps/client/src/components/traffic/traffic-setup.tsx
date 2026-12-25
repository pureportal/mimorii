import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { TrafficSite } from "../../api/client";
import { splitDomains } from "../../api/traffic";
import { api, getServerUrl, jsonBody } from "../../lib/api";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader } from "../ui/card";
import { ConfirmationDialog } from "../ui/confirmation-dialog";
import { Field, FieldLabel } from "../ui/field";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { CodeBlock } from "./code-block";
import { TrackingCode } from "./tracking-code";

export function TrafficSetup({
  site,
  canManage,
  onChanged,
  onDeleted,
}: {
  site: TrafficSite;
  canManage: boolean;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
}) {
  const [domains, setDomains] = useState(site.domains.join(", "));
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function update(input: { domains?: string[]; heatmapsEnabled?: boolean }) {
    setSaving(true);
    try {
      await api(`/v1/traffic-sites/${site.id}`, {
        method: "PATCH",
        ...jsonBody(input),
      });
      await onChanged();
      toast.success("Website updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Website could not be updated");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await api(`/v1/traffic-sites/${site.id}`, { method: "DELETE" });
      onDeleted();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Website could not be deleted");
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <TrackingCode site={site} />
      <Card>
        <CardHeader>
          <h3 className="font-display font-bold">Count every visit</h3>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-6 text-muted">
            Your web server can report page loads without a script, cookies, or IP addresses. That
            also counts visitors who decline.
          </p>
          <CodeBlock label="Add to the site's server block in nginx" code={countingConfig(site)} />
        </CardContent>
      </Card>

      {canManage ? (
        <Card>
          <CardHeader>
            <h3 className="font-display font-bold">Settings</h3>
          </CardHeader>
          <CardContent className="space-y-5">
            <form
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                void update({ domains: splitDomains(domains) });
              }}
            >
              <Field className="flex-1">
                <FieldLabel htmlFor="traffic-domains">Domains</FieldLabel>
                <Input
                  id="traffic-domains"
                  value={domains}
                  onChange={(event) => setDomains(event.target.value)}
                  required
                />
              </Field>
              <Button type="submit" variant="outline" disabled={saving}>
                Save
              </Button>
            </form>
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium">Heatmaps</span>
              <Switch
                checked={site.heatmapsEnabled}
                disabled={saving}
                aria-label="Heatmaps"
                onCheckedChange={(checked) => void update({ heatmapsEnabled: checked })}
              />
            </label>
            <div className="flex justify-end border-t border-line pt-4">
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                Stop tracking
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <ConfirmationDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Stop tracking ${site.title}?`}
        description="All traffic and heatmap data for this website will be deleted."
        confirmLabel="Stop tracking"
        pending={deleting}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function countingConfig(site: TrafficSite): string {
  return `mirror /_visit;
mirror_request_body off;

location = /_visit {
  internal;
  if ($http_sec_fetch_dest != document) { return 204; }
  proxy_method POST;
  proxy_pass ${getServerUrl()}/traffic/count/${site.publicKey};
  proxy_ssl_server_name on;
  proxy_pass_request_body off;
  proxy_set_header Content-Length "";
  proxy_set_header Cookie "";
  proxy_set_header Authorization "";
  proxy_set_header X-Forwarded-For "";
  proxy_set_header X-Real-IP "";
  proxy_set_header X-Original-URL $scheme://$host$request_uri;
  proxy_set_header X-Visitor-Country $http_cf_ipcountry;
  proxy_connect_timeout 1s;
  proxy_read_timeout 2s;
}`;
}
