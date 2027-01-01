import { Radio } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { mimoriiApi, type Heartbeat, type HeartbeatWithToken, type Resource } from "../api/client";
import { formText } from "../lib/form-data";
import { resourceOptionLabels } from "../lib/resource-option-labels";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "./ui/dialog";
import { DurationInput } from "./ui/duration-input";
import { Field, FieldLabel } from "./ui/field";
import { Input, Select } from "./ui/input";

export function HeartbeatDialog({
  open,
  onOpenChange,
  heartbeat,
  resources,
  defaultResourceId,
  teamId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  heartbeat: Heartbeat | null;
  resources: Resource[];
  defaultResourceId?: string;
  teamId: string;
  onSaved: (created?: HeartbeatWithToken) => Promise<void>;
}) {
  const resourceLabels = resourceOptionLabels(resources);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const maxRuntime = form.get("maxRuntimeSeconds");
    const payload = {
      resourceId: formText(form, "resourceId"),
      title: formText(form, "title"),
      intervalSeconds: Number(form.get("intervalSeconds")),
      graceSeconds: Number(form.get("graceSeconds")),
      maxRuntimeSeconds: maxRuntime ? Number(maxRuntime) : null,
      enabled: form.get("enabled") === "on",
    };
    setSaving(true);
    try {
      if (heartbeat) {
        await mimoriiApi().client.PATCH("/heartbeats/{heartbeatId}", {
          params: { path: { heartbeatId: heartbeat.id } },
          body: payload,
        });
        onOpenChange(false);
        await onSaved();
      } else {
        const { data } = await mimoriiApi().client.POST("/heartbeats", {
          body: { teamId, ...payload },
        });
        onOpenChange(false);
        await onSaved(data);
      }
      toast.success(heartbeat ? "Heartbeat updated" : "Heartbeat added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Heartbeat could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title={heartbeat ? "Edit heartbeat" : "Add heartbeat"} />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="heartbeat-name">Name</FieldLabel>
            <Input
              id="heartbeat-name"
              name="title"
              defaultValue={heartbeat?.title}
              required
              maxLength={100}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="heartbeat-resource">Resource</FieldLabel>
            <Select
              id="heartbeat-resource"
              name="resourceId"
              defaultValue={heartbeat?.resourceId ?? defaultResourceId ?? resources[0]?.id}
              required
            >
              {resources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resourceLabels.get(resource.id)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="heartbeat-interval">Expected every</FieldLabel>
              <DurationInput
                id="heartbeat-interval"
                name="intervalSeconds"
                label="Expected every"
                minSeconds={60}
                maxSeconds={2_592_000}
                defaultSeconds={heartbeat?.intervalSeconds ?? 300}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="heartbeat-grace">Grace period</FieldLabel>
              <DurationInput
                id="heartbeat-grace"
                name="graceSeconds"
                label="Grace period"
                minSeconds={0}
                maxSeconds={86_400}
                defaultSeconds={heartbeat?.graceSeconds ?? 60}
                required
              />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="heartbeat-runtime">Maximum runtime</FieldLabel>
            <DurationInput
              id="heartbeat-runtime"
              name="maxRuntimeSeconds"
              label="Maximum runtime"
              minSeconds={60}
              maxSeconds={2_592_000}
              defaultSeconds={heartbeat ? heartbeat.maxRuntimeSeconds : 300}
            />
          </Field>
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              name="enabled"
              type="checkbox"
              defaultChecked={heartbeat?.enabled ?? true}
              className="size-4 accent-violet-strong"
            />
            Enabled
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="coral"
              pending={saving}
              disabled={resources.length === 0}
            >
              <Radio /> {heartbeat ? "Save heartbeat" : "Add heartbeat"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
