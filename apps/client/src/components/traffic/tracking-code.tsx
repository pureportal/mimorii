import { Check } from "lucide-react";
import { useState } from "react";
import type { TrafficSite } from "../../api/client";
import { getServerUrl } from "../../lib/api";
import { Card, CardContent, CardHeader } from "../ui/card";
import { Field, FieldLabel } from "../ui/field";
import { Select } from "../ui/input";
import { CodeBlock } from "./code-block";

const consentModes = [
  { id: "ask", label: "Ask with Mimorii's notice" },
  { id: "banner", label: "Use the site's own banner" },
  { id: "none", label: "Measure without asking" },
] as const;

type ConsentMode = (typeof consentModes)[number]["id"];

export function TrackingCode({ site }: { site: TrafficSite }) {
  const [consent, setConsent] = useState<ConsentMode>("ask");
  return (
    <Card>
      <CardHeader>
        <h3 className="font-display font-bold">Tracking code</h3>
        {site.lastEventAt ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-success-strong">
            <Check className="size-3.5" /> Receiving data
          </span>
        ) : (
          <span className="text-xs text-muted">Waiting for the first visit</span>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <Field className="max-w-sm">
          <FieldLabel htmlFor="traffic-consent">Consent</FieldLabel>
          <Select
            id="traffic-consent"
            value={consent}
            onChange={(event) =>
              setConsent(consentModes.find(({ id }) => id === event.target.value)!.id)
            }
          >
            {consentModes.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
          {consent === "none" ? (
            <p className="text-xs text-muted">Visitors from the EU have to be asked first.</p>
          ) : null}
        </Field>
        <CodeBlock label="Add to every page, inside <head>" code={scriptTag(site, consent)} />
        {consent === "banner" ? (
          <CodeBlock
            label="Call from your banner"
            code={`mimorii.consent(true)\nmimorii.consent(false)`}
          />
        ) : (
          <CodeBlock
            label="Add next to your privacy policy link"
            code={`<button type="button" data-analytics-settings>Privacy settings</button>`}
          />
        )}
        <CodeBlock
          label="Count an event"
          code={`<button data-analytics-event="Signup">Sign up</button>\n<script>mimorii.track("Signup", { plan: "Plus" })</script>`}
        />
      </CardContent>
    </Card>
  );
}

function scriptTag(site: TrafficSite, consent: ConsentMode): string {
  const attributes = {
    ask: ` data-consent="ask" data-name="${escapeAttribute(site.title)}" data-privacy="/privacy"`,
    banner: " data-consent",
    none: "",
  };
  return `<script defer src="${getServerUrl()}/traffic/script.js" data-site="${site.publicKey}"${attributes[consent]}></script>`;
}

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}
