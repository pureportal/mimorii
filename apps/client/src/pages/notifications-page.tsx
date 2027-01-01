import {
  fromSnakeCase,
  notificationEvents,
  type SnakeNotificationConditionGroup,
} from "@mimorii/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  Mail,
  Pencil,
  Plus,
  RotateCcw,
  Route,
  Send,
  Trash2,
  Webhook,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { NotificationChannelDialog } from "../components/notification-channel-dialog";
import { NotificationPolicyDialog } from "../components/notification-policy-dialog";
import { EmptyState, ErrorState, LoadingState } from "../components/page-state";
import { SectionTabs } from "../components/section-tabs";
import { StatusBadge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";
import {
  mimoriiApi,
  type NotificationChannel,
  type NotificationDelivery,
  type NotificationPolicy,
} from "../api/client";
import {
  notificationChannelsKey,
  notificationDeliveriesKey,
  notificationPoliciesKey,
  useNotificationChannels,
  useNotificationDeliveries,
  useNotificationPolicies,
} from "../api/notifications";
import { appRoutes } from "../lib/app-navigation";
import { useAuth } from "../lib/auth";
import { formatCount, formatRelative } from "../lib/format";
import { notificationEventLabels } from "../lib/notification-events";

type NotificationConfirmation =
  | { action: "channel"; item: NotificationChannel }
  | { action: "policy"; item: NotificationPolicy };

export type AlertingSection = "channels" | "rules" | "history";

function deliveryStatusLabel(delivery: NotificationDelivery): string {
  if (delivery.status === "delivered") return "Delivered";
  if (delivery.status === "failed") return "Failed";
  return delivery.attempts ? "Retrying" : "Queued";
}

export function NotificationsPage({ section }: { section: AlertingSection }) {
  const { activeTeam } = useAuth();
  const teamId = activeTeam!.id;
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selected, setSelected] = useState<NotificationChannel | null>(null);
  const [policyDialogOpen, setPolicyDialogOpen] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState<NotificationPolicy | null>(null);
  const [confirmation, setConfirmation] = useState<NotificationConfirmation | null>(null);
  const [visibleDeliveryCount, setVisibleDeliveryCount] = useState(20);
  const channels = useNotificationChannels(teamId, { enabled: section !== "history" });
  const deliveries = useNotificationDeliveries(teamId, { enabled: section === "history" });
  const policies = useNotificationPolicies(teamId, { enabled: section === "rules" });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [...notificationChannelsKey, teamId] }),
      queryClient.invalidateQueries({ queryKey: [...notificationDeliveriesKey, teamId] }),
      queryClient.invalidateQueries({ queryKey: [...notificationPoliciesKey, teamId] }),
    ]);
  };
  const test = useMutation({
    mutationFn: async (id: string) =>
      (
        await mimoriiApi().client.POST("/notification-channels/{notificationChannelId}/test", {
          params: { path: { notificationChannelId: id } },
        })
      ).data!,
    onSuccess: async (delivery) => {
      await refresh();
      if (delivery.status === "delivered") toast.success("Test delivered");
      else if (delivery.status === "pending") toast.info("Test queued for retry");
      else toast.error(delivery.error ?? "Test delivery failed");
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      mimoriiApi().client.DELETE("/notification-channels/{notificationChannelId}", {
        params: { path: { notificationChannelId: id } },
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Channel deleted");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirmation(null),
  });
  const retry = useMutation({
    mutationFn: async (id: string) =>
      (
        await mimoriiApi().client.POST("/notification-deliveries/{notificationDeliveryId}/retry", {
          params: { path: { notificationDeliveryId: id } },
        })
      ).data!,
    onSuccess: async (delivery) => {
      await refresh();
      if (delivery.status === "delivered") toast.success("Delivery sent");
      else if (delivery.status === "pending") toast.info("Delivery queued for retry");
      else toast.error(delivery.error ?? "Delivery failed");
    },
    onError: (error) => toast.error(error.message),
  });
  const removePolicy = useMutation({
    mutationFn: (id: string) =>
      mimoriiApi().client.DELETE("/notification-policies/{notificationPolicyId}", {
        params: { path: { notificationPolicyId: id } },
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Rule deleted");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirmation(null),
  });

  if (channels.isLoading || deliveries.isLoading || policies.isLoading) return <LoadingState />;
  if (channels.isLoadingError || deliveries.isLoadingError || policies.isLoadingError) {
    return (
      <ErrorState
        retry={() => {
          void channels.refetch();
          void deliveries.refetch();
          void policies.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div
        data-guide-page="alerting-summary"
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
      >
        <p className="text-sm text-muted">
          {section === "channels"
            ? formatCount(channels.data?.length ?? 0, "channel")
            : section === "rules"
              ? formatCount(policies.data?.length ?? 0, "rule")
              : formatCount(deliveries.data?.length ?? 0, "delivery", "deliveries")}
        </p>
        {section === "channels" ? (
          <Button
            variant="coral"
            onClick={() => {
              setSelected(null);
              setDialogOpen(true);
            }}
          >
            <Plus /> Add channel
          </Button>
        ) : section === "rules" ? (
          <Button
            variant="coral"
            onClick={() => {
              setSelectedPolicy(null);
              setPolicyDialogOpen(true);
            }}
          >
            <Route /> Add rule
          </Button>
        ) : null}
      </div>

      <SectionTabs
        label="Alerting"
        items={[
          { label: "Channels", to: appRoutes.alertChannels },
          { label: "Routing rules", to: appRoutes.alertRules },
          { label: "Delivery history", to: appRoutes.alertHistory },
        ]}
        className="lg:hidden"
      />

      <div data-guide-page="alerting-content">
        {section === "channels" ? (
          channels.data?.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {channels.data.map((channel) => {
                const Icon =
                  channel.type === "email" ? Mail : channel.type === "webhook" ? Webhook : BellRing;
                return (
                  <Card key={channel.id} className="p-5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
                        <Icon className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display font-bold">{channel.title}</h3>
                          <StatusBadge status={channel.enabled ? "operational" : "paused"}>
                            {channel.enabled ? "Enabled" : "Disabled"}
                          </StatusBadge>
                        </div>
                        <p className="mt-1 truncate text-sm text-muted">{channel.target}</p>
                        <p className="mt-2 text-xs text-muted">
                          {channel.lastDeliveredAt
                            ? `Last delivery ${formatRelative(channel.lastDeliveredAt)}`
                            : "No deliveries yet"}
                        </p>
                      </div>
                      {channel.lastDeliveryStatus ? (
                        <StatusBadge status={channel.lastDeliveryStatus} />
                      ) : null}
                    </div>
                    <div className="mt-4 flex justify-end gap-2 border-t border-line pt-4">
                      <Button variant="ghost" size="sm" onClick={() => test.mutate(channel.id)}>
                        <Send /> Test
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelected(channel);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil /> Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirmation({ action: "channel", item: channel })}
                      >
                        <Trash2 /> Delete
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <EmptyState title="No notification channels" illustration="empty" />
          )
        ) : null}

        {section === "rules" ? (
          <section>
            {policies.data?.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {policies.data.map((policy) => (
                  <Card key={policy.id} className="p-5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 place-items-center rounded-xl bg-mint/20 text-success-strong">
                        <Route className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display font-bold">{policy.title}</h4>
                          <StatusBadge status={policy.enabled ? "operational" : "paused"}>
                            {policy.enabled ? "Enabled" : "Disabled"}
                          </StatusBadge>
                        </div>
                        <p className="mt-1 text-sm text-muted">
                          {policy.allChannels ? "All" : policy.channelNames.join(", ")}
                        </p>
                        <p className="mt-2 text-xs text-muted">
                          {formatCount(policy.events.length, "event")}
                          {conditionCount(policy.condition)
                            ? ` · ${formatCount(conditionCount(policy.condition), "condition")}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex justify-end gap-2 border-t border-line pt-4">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedPolicy(policy);
                          setPolicyDialogOpen(true);
                        }}
                      >
                        <Pencil /> Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirmation({ action: "policy", item: policy })}
                      >
                        <Trash2 /> Delete
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <EmptyState title="No notification rules" />
            )}
          </section>
        ) : null}

        {section === "history" ? (
          <Card>
            <CardContent className="p-0 md:p-5 md:pt-5">
              {deliveries.data?.length ? (
                <>
                  <div className="divide-y divide-line md:hidden">
                    {deliveries.data.slice(0, visibleDeliveryCount).map((delivery) => (
                      <article key={delivery.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate font-semibold">{delivery.channelName}</h3>
                            <p className="mt-1 text-xs text-muted">
                              {
                                notificationEventLabels[
                                  fromSnakeCase(notificationEvents, delivery.event)
                                ]
                              }
                            </p>
                          </div>
                          <StatusBadge status={delivery.status}>
                            {deliveryStatusLabel(delivery)}
                          </StatusBadge>
                        </div>
                        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                          <div>
                            <dt className="text-[11px] text-muted">Time</dt>
                            <dd className="mt-1 font-medium">
                              {formatRelative(delivery.createdAt)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-muted">Attempts</dt>
                            <dd className="mt-1 font-medium">{delivery.attempts}</dd>
                          </div>
                        </dl>
                        {delivery.error ? (
                          <p className="mt-3 break-words rounded-xl bg-danger/7 p-3 text-xs text-danger">
                            {delivery.error}
                          </p>
                        ) : null}
                        {delivery.status === "failed" ? (
                          <div className="mt-3 flex justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => retry.mutate(delivery.id)}
                            >
                              <RotateCcw /> Retry
                            </Button>
                          </div>
                        ) : null}
                      </article>
                    ))}
                    {visibleDeliveryCount < deliveries.data.length ? (
                      <div className="flex justify-center p-4">
                        <Button
                          variant="outline"
                          onClick={() => setVisibleDeliveryCount((count) => count + 20)}
                        >
                          Load more
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <table className="hidden w-full min-w-[680px] text-left text-sm md:table">
                    <thead className="text-xs text-muted">
                      <tr>
                        <th className="pb-3 font-medium">Channel</th>
                        <th className="pb-3 font-medium">Event</th>
                        <th className="pb-3 font-medium">Time</th>
                        <th className="pb-3 font-medium">Attempts</th>
                        <th className="pb-3 font-medium">Error</th>
                        <th className="pb-3 text-right font-medium">Status</th>
                        <th className="pb-3" />
                      </tr>
                    </thead>
                    <tbody>
                      {deliveries.data.map((delivery) => (
                        <tr key={delivery.id} className="border-t border-line">
                          <td className="py-3 font-semibold">{delivery.channelName}</td>
                          <td className="py-3 text-muted">
                            {
                              notificationEventLabels[
                                fromSnakeCase(notificationEvents, delivery.event)
                              ]
                            }
                          </td>
                          <td className="py-3 text-muted">{formatRelative(delivery.createdAt)}</td>
                          <td className="py-3 text-muted">{delivery.attempts}</td>
                          <td className="max-w-72 break-words py-3 text-muted">
                            {delivery.error ?? "—"}
                          </td>
                          <td className="py-3 text-right">
                            <StatusBadge status={delivery.status}>
                              {deliveryStatusLabel(delivery)}
                            </StatusBadge>
                          </td>
                          <td className="py-3 text-right">
                            {delivery.status === "failed" ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => retry.mutate(delivery.id)}
                              >
                                <RotateCcw /> Retry
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <div className="grid h-32 place-items-center text-sm text-muted">No deliveries</div>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <NotificationChannelDialog
        key={selected?.id ?? "new"}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        channel={selected}
        teamId={teamId}
        onSaved={refresh}
      />
      <NotificationPolicyDialog
        key={selectedPolicy?.id ?? "new-policy"}
        open={policyDialogOpen}
        onOpenChange={setPolicyDialogOpen}
        policy={selectedPolicy}
        channels={channels.data ?? []}
        teamId={teamId}
        onSaved={refresh}
      />
      <ConfirmationDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
        title={`Delete ${confirmation?.item.title ?? "notification item"}?`}
        confirmLabel={confirmation?.action === "policy" ? "Delete rule" : "Delete channel"}
        pending={remove.isPending || removePolicy.isPending}
        onConfirm={() => {
          if (!confirmation) return;
          if (confirmation.action === "channel") remove.mutate(confirmation.item.id);
          else removePolicy.mutate(confirmation.item.id);
        }}
      />
    </div>
  );
}

function conditionCount(
  node: SnakeNotificationConditionGroup | SnakeNotificationConditionGroup["conditions"][number]
): number {
  if (node.kind === "condition") return 1;
  return node.conditions.reduce((total, condition) => total + conditionCount(condition), 0);
}
