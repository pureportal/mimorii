import {
  appKinds,
  fromSnakeCase,
  resourceAlertMetrics,
  resourceAlertOperators,
  snakeCase,
} from "@mimorii/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Battery,
  Bell,
  Database,
  Eye,
  ImageIcon,
  Logs,
  MemoryStick,
  MousePointerClick,
  Network,
  Pencil,
  Radio,
  Trash2,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckDetailsDialog } from "../components/check-details-dialog";
import { CheckHealthSummary } from "../components/check-health-summary";
import { CheckHistoryChart } from "../components/check-history-chart";
import { CheckTypeIcon } from "../components/check-type-icon";
import {
  AppHighlights,
  HeartbeatFacts,
  HeartbeatProblems,
  HeartbeatStateLine,
  HeartbeatStatusBadge,
  HeartbeatTimeline,
} from "../components/heartbeat-insights";
import { ErrorState, LoadingState, StateArtwork } from "../components/page-state";
import { ResourceImage } from "../components/resource-image";
import { ResourceImageDialog } from "../components/resource-image-dialog";
import { StatusBadge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "../components/ui/dialog";
import { Field, FieldLabel } from "../components/ui/field";
import { Input, Select, Textarea } from "../components/ui/input";
import { appRoutes } from "../lib/app-navigation";
import { useAuth } from "../lib/auth";
import {
  checkPassingLabel,
  createCheckHistorySeries,
  isValidityCheckType,
} from "../lib/check-health";
import { formatInterval, formatPercent, formatRelative } from "../lib/format";
import { resourceTypeLabel } from "../lib/resource-option-labels";
import {
  collectPages,
  mimoriiApi,
  type Agent,
  type Check,
  type Resource,
  type ResourceAlert,
} from "../api/client";
import { useCheckHistory, useChecks } from "../api/checks";
import { heartbeatsKey, useHeartbeats } from "../api/heartbeats";
import { useAgents } from "../api/agents";
import { resourcesKey } from "../api/resources";
import { overviewKey } from "../api/reports";
import { useTrafficSites } from "../api/traffic";

type AlertMetric = ResourceAlert["metric"];
type AlertOperator = ResourceAlert["operator"];

const alertMetrics = resourceAlertMetrics.map(snakeCase);
const alertOperators = resourceAlertOperators.map(snakeCase);

export function ResourceDetailPage() {
  const { id = "" } = useParams();
  const { activeTeam } = useAuth();
  const teamId = activeTeam!.id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedCheckId, setSelectedCheckId] = useState<string | null>(null);
  const [detailsCheck, setDetailsCheck] = useState<Check | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState<ResourceAlert | null>(null);
  const resource = useQuery({
    queryKey: ["resource", teamId, id],
    queryFn: async () => {
      const { data } = await mimoriiApi().client.GET("/resources/{resourceId}", {
        params: { path: { resourceId: id } },
      });
      return data!;
    },
    refetchInterval: 30_000,
  });
  const checks = useChecks(teamId, { resourceId: id, refetchInterval: 30_000 });
  const heartbeats = useHeartbeats(teamId, { resourceId: id, refetchInterval: 30_000 });
  const agents = useAgents(teamId);
  const activeCheckId =
    selectedCheckId ??
    (checks.data?.find((check) => !isValidityCheckType(check.type)) ?? checks.data?.[0])?.id ??
    null;
  const history = useCheckHistory(activeCheckId, { refetchInterval: 30_000 });
  const alerts = useQuery({
    queryKey: ["resource-alerts", teamId, id],
    queryFn: () =>
      collectPages(async (cursor) => {
        const { data } = await mimoriiApi().client.GET("/resources/{resourceId}/alerts", {
          params: { path: { resourceId: id }, query: { limit: 100, cursor } },
        });
        return data;
      }),
    enabled: resource.data?.agent?.kind === "mobile",
    refetchInterval: 30_000,
  });
  const trafficSites = useTrafficSites(teamId);
  const trafficSite = trafficSites.data?.find((site) => site.resourceId === id) ?? null;
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["resource", teamId, id] }),
      queryClient.invalidateQueries({ queryKey: resourcesKey }),
      queryClient.invalidateQueries({ queryKey: ["get", "/checks"] }),
      queryClient.invalidateQueries({ queryKey: heartbeatsKey }),
      queryClient.invalidateQueries({ queryKey: [...overviewKey, teamId] }),
      queryClient.invalidateQueries({ queryKey: ["resource-alerts", teamId, id] }),
    ]);
  };

  if (
    resource.isLoading ||
    checks.isLoading ||
    heartbeats.isLoading ||
    agents.isLoading ||
    alerts.isLoading ||
    trafficSites.isLoading
  )
    return <LoadingState />;
  if (
    resource.isLoadingError ||
    checks.isLoadingError ||
    heartbeats.isLoadingError ||
    !resource.data
  )
    return (
      <ErrorState
        retry={() => {
          void resource.refetch();
          void checks.refetch();
          void heartbeats.refetch();
        }}
      />
    );
  const currentAgent = agents.data?.find((agent) => agent.id === resource.data.agent?.id);
  const deviceStatus = currentAgent?.deviceStatus;
  const chartData = (history.data ?? []).toReversed();
  const activeCheck = checks.data?.find((check) => check.id === activeCheckId);
  const historyHeartbeat = activeCheckId ? undefined : heartbeats.data?.[0];
  const hasHistorySeries = activeCheck
    ? createCheckHistorySeries(activeCheck.type, chartData).length > 0
    : false;

  async function removeResource() {
    setDeleting(true);
    try {
      await mimoriiApi().client.DELETE("/resources/{resourceId}", {
        params: { path: { resourceId: id } },
      });
      await queryClient.invalidateQueries({ queryKey: resourcesKey });
      void navigate(appRoutes.resources);
      toast.success("Resource deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Resource could not be deleted");
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  return (
    <div className="space-y-6">
      <div
        data-guide-page="resource-heading"
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start"
      >
        <div className="min-w-0 flex-1">
          <Button asChild variant="ghost" size="sm" className="-ml-3 mb-2">
            <Link to={appRoutes.resources}>
              <ArrowLeft /> Resources
            </Link>
          </Button>
          <div className="flex items-start gap-4">
            <ResourceImage
              resource={resource.data}
              className="size-16 rounded-2xl"
              iconClassName="size-7"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-3xl font-black tracking-tight">
                  {resource.data.title}
                </h2>
                <StatusBadge status={resource.data.status} />
              </div>
              <div className="mt-2 flex h-6 items-center gap-3 text-sm text-muted">
                {resourceTypeLabel(resource.data)}
                {resource.data.inMaintenance ? <StatusBadge status="maintenance" /> : null}
              </div>
              {resource.data.description ? (
                <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
                  {resource.data.description}
                </p>
              ) : null}
              {resource.data.tags.length ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {resource.data.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg bg-ink/5 px-2 py-1 text-[11px] font-medium text-muted"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
          {activeTeam!.logsEnabled && resource.data.logQuery ? (
            <Button asChild variant="outline">
              <Link
                to={`${appRoutes.logs}?${new URLSearchParams({ query: resource.data.logQuery })}`}
              >
                <Logs /> Logs
              </Link>
            </Button>
          ) : null}
          {trafficSite ? (
            <Button asChild variant="outline">
              <Link to={appRoutes.trafficSite(trafficSite.id)}>
                <MousePointerClick /> Traffic
              </Link>
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => setImageOpen(true)}>
            <ImageIcon /> Change image
          </Button>
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            <Pencil /> Edit
          </Button>
          <Button variant="danger" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> Delete
          </Button>
        </div>
      </div>

      {deviceStatus ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <HostMetric
            icon={Battery}
            label="Battery"
            value={
              deviceStatus.battery.percent == null
                ? "—"
                : `${deviceStatus.battery.percent.toFixed(0)}%`
            }
          />
          <HostMetric
            icon={MemoryStick}
            label="Memory"
            value={`${percentage(deviceStatus.memory.totalBytes - deviceStatus.memory.availableBytes, deviceStatus.memory.totalBytes)}%`}
          />
          <HostMetric
            icon={Database}
            label="Storage"
            value={`${percentage(deviceStatus.storage.totalBytes - deviceStatus.storage.availableBytes, deviceStatus.storage.totalBytes)}%`}
          />
          <HostMetric
            icon={Network}
            label="Internet"
            value={deviceStatus.connectivity.internetValidated ? "Available" : "Unavailable"}
          />
        </section>
      ) : null}

      <section className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card data-guide-page="resource-history">
          <CardHeader>
            <div>
              <h3 className="font-display font-bold">History</h3>
              <p className="mt-1 text-xs text-muted">
                {activeCheckId
                  ? checks.data?.find((check) => check.id === activeCheckId)?.title
                  : historyHeartbeat
                    ? historyHeartbeat.title
                    : "No check selected"}
              </p>
            </div>
            {checks.data?.length ? (
              <Select
                value={activeCheckId ?? ""}
                onChange={(event) => setSelectedCheckId(event.target.value)}
                className="h-9 w-48"
              >
                {checks.data.map((check) => (
                  <option key={check.id} value={check.id}>
                    {check.title}
                  </option>
                ))}
              </Select>
            ) : null}
          </CardHeader>
          {historyHeartbeat ? (
            <CardContent className="space-y-5">
              <HeartbeatTimeline timeline={historyHeartbeat.timeline} />
              <HeartbeatFacts heartbeat={historyHeartbeat} />
              {resource.data.app ? (
                <AppHighlights
                  app={fromSnakeCase(appKinds, resource.data.app)}
                  heartbeat={historyHeartbeat}
                />
              ) : null}
            </CardContent>
          ) : (
            <CardContent className="h-72 pl-1 sm:pl-3">
              {history.isLoading ? (
                <LoadingState />
              ) : activeCheck && hasHistorySeries ? (
                <CheckHistoryChart check={activeCheck} results={chartData} />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1 text-sm text-muted">
                  <StateArtwork illustration="analysis" />
                  <span>Waiting for results</span>
                </div>
              )}
            </CardContent>
          )}
        </Card>

        <div data-guide-page="resource-monitors" className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <h3 className="font-display font-bold">Checks</h3>
              <Button asChild variant="ghost" size="sm">
                <Link to={appRoutes.checksForResource(id)}>Manage checks</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {checks.data?.map((check) => (
                <div key={check.id} className="rounded-xl border border-line p-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
                      <CheckTypeIcon type={check.type} className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{check.title}</p>
                      <p className="text-xs text-muted">
                        {checkExecutionLabel(check.execution, agents.data ?? [])}
                        {check.passing24h !== null
                          ? ` · ${checkPassingLabel(check.type)} ${formatPercent(check.passing24h)}`
                          : ""}
                      </p>
                    </div>
                    <StatusBadge status={check.status} />
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Show details"
                      aria-label={`Show details for ${check.title}`}
                      onClick={() => setDetailsCheck(check)}
                    >
                      <Eye />
                    </Button>
                  </div>
                  {check.lastCheckedAt ? (
                    <CheckHealthSummary check={check} className="mt-3" />
                  ) : null}
                  <div className="mt-2 flex justify-between text-[11px] text-muted">
                    <span>Every {formatInterval(check.intervalSeconds)}</span>
                    <span>
                      {check.lastCheckedAt
                        ? formatRelative(check.lastCheckedAt)
                        : "Waiting for first run"}
                    </span>
                  </div>
                </div>
              ))}
              {!checks.data?.length ? (
                <div className="grid h-40 place-items-center text-sm text-muted">No checks</div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="font-display font-bold">Heartbeats</h3>
              <Button asChild variant="ghost" size="sm">
                <Link to={appRoutes.heartbeatsForResource(id)}>Manage heartbeats</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {heartbeats.data?.map((heartbeat) => (
                <div key={heartbeat.id} className="space-y-3 rounded-xl border border-line p-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-xl bg-mint/20 text-success-strong">
                      <Radio className="size-4" />
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {heartbeat.title}
                    </p>
                    <HeartbeatStatusBadge heartbeat={heartbeat} />
                  </div>
                  <HeartbeatStateLine heartbeat={heartbeat} />
                  <HeartbeatProblems heartbeat={heartbeat} />
                </div>
              ))}
              {!heartbeats.data?.length ? (
                <div className="grid h-24 place-items-center text-sm text-muted">No heartbeats</div>
              ) : null}
            </CardContent>
          </Card>
          {resource.data.agent?.kind === "mobile" ? (
            <Card>
              <CardHeader>
                <h3 className="font-display font-bold">Alerts</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedAlert(null);
                    setAlertOpen(true);
                  }}
                >
                  <Bell /> Add alert
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {alerts.data?.map((alert) => (
                  <div
                    key={alert.id}
                    className="flex items-center gap-3 rounded-xl border border-line p-3"
                  >
                    <StatusBadge status={alert.active ? "down" : alert.enabled ? "up" : "paused"} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{alert.title}</p>
                      <p className="text-xs text-muted">
                        {metricLabel(alert.metric)} {alertOperatorSymbol(alert.operator)}{" "}
                        {String(alert.threshold)}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Edit ${alert.title}`}
                      onClick={() => {
                        setSelectedAlert(alert);
                        setAlertOpen(true);
                      }}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete ${alert.title}`}
                      onClick={async () => {
                        try {
                          await mimoriiApi().client.DELETE("/resource-alerts/{alertId}", {
                            params: { path: { alertId: alert.id } },
                          });
                          await alerts.refetch();
                        } catch (error) {
                          toast.error(
                            error instanceof Error ? error.message : "Alert could not be deleted"
                          );
                        }
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
                {!alerts.data?.length ? (
                  <div className="grid h-24 place-items-center text-sm text-muted">No alerts</div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </section>

      <EditResourceDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        resource={resource.data}
        onSaved={refresh}
      />
      <AlertRuleDialog
        open={alertOpen}
        onOpenChange={setAlertOpen}
        resourceId={id}
        rule={selectedAlert}
        onSaved={async () => {
          await alerts.refetch();
        }}
      />
      <ResourceImageDialog
        open={imageOpen}
        onOpenChange={setImageOpen}
        resource={resource.data}
        onSaved={refresh}
      />
      <CheckDetailsDialog
        open={Boolean(detailsCheck)}
        onOpenChange={(open) => {
          if (!open) setDetailsCheck(null);
        }}
        check={detailsCheck}
        resourceName={resource.data.title}
      />
      <ConfirmationDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${resource.data.title}?`}
        description="Its monitoring history will also be deleted."
        confirmLabel="Delete resource"
        pending={deleting}
        onConfirm={() => void removeResource()}
      />
    </div>
  );
}

function percentage(used: number, total: number): string {
  return (total ? (used / total) * 100 : 0).toFixed(1);
}

function checkExecutionLabel(execution: Check["execution"], agents: Agent[]): string {
  if (execution.kind === "direct") return "Direct";
  return agents.find((agent) => agent.id === execution.agentId)?.title ?? "Agent";
}

function HostMetric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Battery;
  label: string;
  value: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3 text-sm text-muted">
        <span className="grid size-9 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
          <Icon className="size-4" />
        </span>
        {label}
      </div>
      <p className="mt-4 font-display text-2xl font-black">{value}</p>
    </Card>
  );
}

function AlertRuleDialog({
  open,
  onOpenChange,
  resourceId,
  rule,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resourceId: string;
  rule: ResourceAlert | null;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState("Resource threshold");
  const [metric, setMetric] = useState<AlertMetric>("storage_percent");
  const [operator, setOperator] = useState<AlertOperator>("greater_than_or_equal");
  const [threshold, setThreshold] = useState("90");
  const [recoveryThreshold, setRecoveryThreshold] = useState("80");
  const [requiredSamples, setRequiredSamples] = useState("2");
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const booleanMetric = isBooleanAlertMetric(metric);

  useEffect(() => {
    if (!open) return;
    setName(rule?.title ?? "Resource threshold");
    setMetric(rule?.metric ?? "storage_percent");
    setOperator(rule?.operator ?? "greater_than_or_equal");
    setThreshold(String(rule?.threshold ?? 90));
    setRecoveryThreshold(
      rule?.recoveryThreshold === null || rule?.recoveryThreshold === undefined
        ? ""
        : String(rule.recoveryThreshold)
    );
    setRequiredSamples(String(rule?.requiredSamples ?? 2));
    setEnabled(rule?.enabled ?? true);
    setError("");
  }, [open, rule]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const settings = {
        title: name,
        metric,
        operator: booleanMetric ? ("equals" as const) : operator,
        threshold: booleanMetric ? threshold === "true" : Number(threshold),
        recoveryThreshold: booleanMetric
          ? threshold !== "true"
          : recoveryThreshold
            ? Number(recoveryThreshold)
            : null,
        requiredSamples: Number(requiredSamples),
        enabled,
      };
      await (rule
        ? mimoriiApi().client.PATCH("/resource-alerts/{alertId}", {
            params: { path: { alertId: rule.id } },
            body: settings,
          })
        : mimoriiApi().client.POST("/resource-alerts", { body: { resourceId, ...settings } }));
      await onSaved();
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Alert could not be saved");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title={rule ? "Edit alert" : "Add alert"} />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="alert-name">Name</FieldLabel>
            <Input
              id="alert-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="alert-metric">Metric</FieldLabel>
              <Select
                id="alert-metric"
                value={metric}
                onChange={(event) => {
                  const value = alertMetrics.find((item) => item === event.target.value);
                  if (value) {
                    setMetric(value);
                    setThreshold(isBooleanAlertMetric(value) ? "true" : "90");
                    setRecoveryThreshold(isBooleanAlertMetric(value) ? "" : "80");
                  }
                }}
              >
                {alertMetrics.map((value) => (
                  <option key={value} value={value}>
                    {metricLabel(value)}
                  </option>
                ))}
              </Select>
            </Field>
            {!booleanMetric ? (
              <Field>
                <FieldLabel htmlFor="alert-operator">Operator</FieldLabel>
                <Select
                  id="alert-operator"
                  value={operator}
                  onChange={(event) => {
                    const value = alertOperators.find((item) => item === event.target.value);
                    if (value) {
                      setOperator(value);
                      const trigger = Number(threshold);
                      if (Number.isFinite(trigger)) {
                        setRecoveryThreshold(
                          String(
                            value === "less_than" || value === "less_than_or_equal"
                              ? trigger + 10
                              : trigger - 10
                          )
                        );
                      }
                    }
                  }}
                >
                  {alertOperators
                    .filter((value) => value !== "equals")
                    .map((value) => (
                      <option key={value} value={value}>
                        {alertOperatorSymbol(value)}
                      </option>
                    ))}
                </Select>
              </Field>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="alert-threshold">Threshold</FieldLabel>
              {booleanMetric ? (
                <Select
                  id="alert-threshold"
                  value={threshold}
                  onChange={(event) => setThreshold(event.target.value)}
                >
                  <option value="true">True</option>
                  <option value="false">False</option>
                </Select>
              ) : (
                <Input
                  id="alert-threshold"
                  type="number"
                  step="any"
                  value={threshold}
                  onChange={(event) => setThreshold(event.target.value)}
                  required
                />
              )}
            </Field>
            {!booleanMetric ? (
              <Field>
                <FieldLabel htmlFor="alert-recovery">Recovery</FieldLabel>
                <Input
                  id="alert-recovery"
                  type="number"
                  step="any"
                  value={recoveryThreshold}
                  onChange={(event) => setRecoveryThreshold(event.target.value)}
                />
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="alert-samples">Samples</FieldLabel>
              <Input
                id="alert-samples"
                type="number"
                min={1}
                max={10}
                value={requiredSamples}
                onChange={(event) => setRequiredSamples(event.target.value)}
                required
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              className="size-4 accent-[var(--color-lavender)]"
            />
            Enabled
          </label>
          <DialogFooter error={error}>
            <Button type="submit" variant="coral" pending={busy}>
              {rule ? "Save" : "Save alert"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function metricLabel(metric: AlertMetric): string {
  const labels: Record<AlertMetric, string> = {
    battery_percent: "Battery",
    battery_temperature_celsius: "Battery temperature",
    memory_percent: "Memory",
    storage_percent: "Storage",
    internet_available: "Internet available",
    low_memory: "Low memory",
    background_restricted: "Background restricted",
  };
  return labels[metric];
}

function alertOperatorSymbol(operator: AlertOperator): string {
  return (
    {
      greater_than: ">",
      greater_than_or_equal: "≥",
      less_than: "<",
      less_than_or_equal: "≤",
      equals: "=",
    } as const
  )[operator];
}

function isBooleanAlertMetric(metric: AlertMetric): boolean {
  return (
    metric === "internet_available" || metric === "low_memory" || metric === "background_restricted"
  );
}

function EditResourceDialog({
  open,
  onOpenChange,
  resource,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resource: Resource;
  onSaved: () => Promise<void>;
}) {
  const { activeTeam } = useAuth();
  const [name, setName] = useState(resource.title);
  const [description, setDescription] = useState(resource.description ?? "");
  const [tags, setTags] = useState(resource.tags.join(", "));
  const [logQuery, setLogQuery] = useState(resource.logQuery ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setName(resource.title);
      setDescription(resource.description ?? "");
      setTags(resource.tags.join(", "));
      setLogQuery(resource.logQuery ?? "");
      setError("");
    }
  }, [open, resource]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await mimoriiApi().client.PATCH("/resources/{resourceId}", {
        params: { path: { resourceId: resource.id } },
        body: {
          title: name,
          description,
          tags: tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
          ...(activeTeam!.logsEnabled ? { logQuery: logQuery.trim() || null } : {}),
        },
      });
      await onSaved();
      toast.success("Resource updated");
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Resource could not be updated");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="Edit resource" />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="edit-name">Name</FieldLabel>
            <Input
              id="edit-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="edit-description">Description</FieldLabel>
            <Textarea
              id="edit-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="edit-tags">Tags</FieldLabel>
            <Input id="edit-tags" value={tags} onChange={(event) => setTags(event.target.value)} />
          </Field>
          {activeTeam!.logsEnabled ? (
            <Field>
              <FieldLabel htmlFor="edit-log-query">Log query</FieldLabel>
              <Input
                id="edit-log-query"
                value={logQuery}
                onChange={(event) => setLogQuery(event.target.value)}
                placeholder='{service="api"}'
                maxLength={2000}
                className="font-mono"
                spellCheck={false}
              />
            </Field>
          ) : null}
          <DialogFooter error={error}>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="coral" pending={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
