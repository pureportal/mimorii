import { connectTargets, type ConnectTarget } from "@pureportal/catalog";
import { Bot, Check, Copy, ExternalLink } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { mcpServerUrl } from "../lib/api";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";
import { Field, FieldLabel } from "./ui/field";
import { Input } from "./ui/input";

const CLOUD_ORIGIN_KEY = "mimorii.machdochCloudOrigin";

export function ConnectAgentCard() {
  const targets = connectTargets({ slug: "mimorii", name: "Mimorii", mcpUrl: mcpServerUrl() });
  const links = targets.filter((target) => target.kind === "link" || target.kind === "cloud-link");
  const texts = targets.filter((target) => target.kind === "command" || target.kind === "copy");

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
            <Bot />
          </span>
          <h2 className="font-display font-bold">Connect an agent</h2>
        </div>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="flex flex-wrap gap-2">
          {links.map((target) =>
            target.kind === "cloud-link" ? (
              <CloudLink key={target.id} label={target.label} path={target.path} />
            ) : target.kind === "link" ? (
              <Button key={target.id} asChild variant="outline">
                <a href={target.href}>
                  {target.label} <ExternalLink />
                </a>
              </Button>
            ) : null
          )}
        </div>
        {texts.map((target) => (
          <CopyField key={target.id} target={target} />
        ))}
      </CardContent>
    </Card>
  );
}

function CloudLink({ label, path }: { label: string; path: string }) {
  const [origin, setOrigin] = useState(() => localStorage.getItem(CLOUD_ORIGIN_KEY));
  const [asking, setAsking] = useState(false);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("origin");
    if (typeof value !== "string") return;
    try {
      const parsed = new URL(value);
      localStorage.setItem(CLOUD_ORIGIN_KEY, parsed.origin);
      setOrigin(parsed.origin);
      setAsking(false);
      window.open(new URL(path, parsed.origin).href, "_blank", "noopener");
    } catch {
      toast.error("Enter the address of your machdoch.cloud");
    }
  }

  if (origin && !asking) {
    return (
      <Button asChild variant="outline">
        <a href={new URL(path, origin).href} target="_blank" rel="noreferrer">
          {label} <ExternalLink />
        </a>
      </Button>
    );
  }
  if (!asking) {
    return (
      <Button variant="outline" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <form className="flex w-full items-end gap-2" onSubmit={save}>
      <Field className="flex-1">
        <FieldLabel htmlFor="machdoch-cloud-origin">machdoch.cloud address</FieldLabel>
        <Input
          id="machdoch-cloud-origin"
          name="origin"
          type="url"
          required
          placeholder="https://machdoch.cloud"
        />
      </Field>
      <Button type="submit">{label}</Button>
    </form>
  );
}

function CopyField({ target }: { target: Extract<ConnectTarget, { kind: "command" | "copy" }> }) {
  const [copied, setCopied] = useState(false);
  const text = target.kind === "command" ? target.command : target.text;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      toast.error(`${target.label} could not be copied`);
    }
  }

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[.16em] text-muted">{target.label}</p>
      <div className="mt-2 flex items-start gap-2">
        <pre className="min-w-0 flex-1 overflow-x-auto rounded-xl bg-night px-4 py-3 text-sm text-white">
          {text}
        </pre>
        <Button
          variant="outline"
          size="icon"
          aria-label={`Copy ${target.label}`}
          onClick={() => void copy()}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}
