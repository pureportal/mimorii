import { useMutation, useQueryClient } from "@tanstack/react-query";
import { History, Plus, RotateCw, Trash2, Webhook } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { WebhookEventType, WebhookSubscription } from "../api/client";
import { formatRelative } from "../lib/format";
import {
  createWebhookSubscription,
  deleteWebhookSubscription,
  redeliverWebhookDelivery,
  useWebhookDeliveries,
  useWebhookSubscriptions,
  webhookEventLabels,
  webhookEventTypes,
  webhookSubscriptionsQueryKey,
} from "../lib/webhooks";
import { OneTimeSecretDialog } from "./one-time-secret-dialog";
import { ErrorState, LoadingState } from "./page-state";
import { StatusBadge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";
import { ConfirmationDialog } from "./ui/confirmation-dialog";
import { Dialog, DialogContent, DialogHeader } from "./ui/dialog";
import { Field, FieldLabel } from "./ui/field";
import { Input } from "./ui/input";

export function WebhooksCard() {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<WebhookSubscription | null>(null);
  const [inspecting, setInspecting] = useState<WebhookSubscription | null>(null);
  const subscriptions = useWebhookSubscriptions();
  const remove = useMutation({
    mutationFn: deleteWebhookSubscription,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: webhookSubscriptionsQueryKey });
      toast.success("Webhook deleted");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setDeleting(null),
  });

  async function showCreated(createdSecret: string) {
    setFormOpen(false);
    setSecret(createdSecret);
    await queryClient.invalidateQueries({ queryKey: webhookSubscriptionsQueryKey });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
              <Webhook />
            </span>
            <h2 className="font-display font-bold">Webhooks</h2>
          </div>
          <Button variant="outline" size="sm" onClick={() => setFormOpen(true)}>
            <Plus /> Create
          </Button>
        </CardHeader>
        <CardContent>
          {subscriptions.isLoading ? <LoadingState /> : null}
          {subscriptions.isLoadingError ? (
            <ErrorState retry={() => void subscriptions.refetch()} />
          ) : null}
          {subscriptions.data?.length ? (
            <div className="divide-y divide-line rounded-xl border border-line">
              {subscriptions.data.map((subscription) => (
                <div key={subscription.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-semibold">
                      <span className="truncate">{subscription.url}</span>
                      {subscription.disabled ? (
                        <StatusBadge status="paused">Disabled</StatusBadge>
                      ) : null}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {subscription.eventTypes.map((type) => webhookEventLabels[type]).join(", ")}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Deliveries to ${subscription.url}`}
                    onClick={() => setInspecting(subscription)}
                  >
                    <History />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${subscription.url}`}
                    onClick={() => setDeleting(subscription)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          ) : subscriptions.isSuccess ? (
            <div className="grid h-24 place-items-center text-sm text-muted">No webhooks</div>
          ) : null}
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Delete webhook?"
        confirmLabel="Delete webhook"
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting);
        }}
      />

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader title="Create webhook" />
          <WebhookForm onCreated={showCreated} />
        </DialogContent>
      </Dialog>

      <OneTimeSecretDialog title="Signing secret" secret={secret} onClose={() => setSecret(null)} />

      <DeliveriesDialog subscription={inspecting} onClose={() => setInspecting(null)} />
    </>
  );
}

function WebhookForm({ onCreated }: { onCreated: (secret: string) => void }) {
  const [url, setUrl] = useState("");
  const [eventTypes, setEventTypes] = useState<WebhookEventType[]>([]);
  const [pending, setPending] = useState(false);

  function toggle(type: WebhookEventType, checked: boolean) {
    setEventTypes((current) =>
      checked ? [...current, type] : current.filter((selected) => selected !== type)
    );
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      const created = await createWebhookSubscription({ url, eventTypes });
      onCreated(created.secret);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Webhook could not be created");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={create}>
      <Field>
        <FieldLabel htmlFor="webhook-url">URL</FieldLabel>
        <Input
          id="webhook-url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          type="url"
          required
          pattern="https://.*"
          placeholder="https://"
        />
      </Field>
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-2 font-semibold">Events</legend>
        {webhookEventTypes.map((type) => (
          <label key={type} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={eventTypes.includes(type)}
              onChange={(event) => toggle(type, event.target.checked)}
              className="size-4 accent-[var(--color-lavender)]"
            />
            {webhookEventLabels[type]}
          </label>
        ))}
      </fieldset>
      <Button type="submit" disabled={pending || eventTypes.length === 0}>
        <Webhook /> Create webhook
      </Button>
    </form>
  );
}

function DeliveriesDialog({
  subscription,
  onClose,
}: {
  subscription: WebhookSubscription | null;
  onClose: () => void;
}) {
  const deliveries = useWebhookDeliveries(subscription);
  const redeliver = useMutation({
    mutationFn: redeliverWebhookDelivery,
    onSuccess: async () => {
      await deliveries.refetch();
      toast.success("Delivery queued");
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog
      open={Boolean(subscription)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader title="Deliveries" />
        {deliveries.isLoading ? <LoadingState /> : null}
        {deliveries.isLoadingError ? <ErrorState retry={() => void deliveries.refetch()} /> : null}
        {deliveries.data?.items.length ? (
          <div className="max-h-96 divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {deliveries.data.items.map((delivery) => (
              <div key={delivery.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{webhookEventLabels[delivery.eventType]}</p>
                  <p className="mt-1 truncate text-xs text-muted">
                    {formatRelative(delivery.createdAt)}
                    {delivery.lastStatus ? ` · HTTP ${delivery.lastStatus}` : ""}
                    {delivery.lastError ? ` · ${delivery.lastError}` : ""}
                  </p>
                </div>
                <StatusBadge status={delivery.status} />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Redeliver"
                  disabled={delivery.status === "pending" || redeliver.isPending}
                  onClick={() => redeliver.mutate(delivery.id)}
                >
                  <RotateCw />
                </Button>
              </div>
            ))}
          </div>
        ) : deliveries.isSuccess ? (
          <div className="grid h-24 place-items-center text-sm text-muted">No deliveries</div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
