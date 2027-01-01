import type { IncidentImpact, IncidentStatus, MaintenanceRecurrence } from "@mimorii/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Clock3,
  NotebookPen,
  Pencil,
  Plus,
  Radio,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  detailedIncidents,
  mimoriiApi,
  type Incident,
  type MaintenanceWindow,
  type Resource,
} from "../api/client";
import { IncidentList } from "../components/incident-list";
import { EmptyState, ErrorState, LoadingState } from "../components/page-state";
import { UpgradeButton, UpgradeState } from "../components/upgrade";
import { ResourcePicker } from "../components/resource-picker";
import { SectionTabs } from "../components/section-tabs";
import { StatusBadge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "../components/ui/dialog";
import { Field, FieldLabel } from "../components/ui/field";
import { Input, Select, Textarea } from "../components/ui/input";
import { appRoutes } from "../lib/app-navigation";
import { useCreateIntent } from "../lib/create-intent";
import { formText } from "../lib/form-data";
import { useAuth } from "../lib/auth";
import { useBillingPlan, useEntitlement } from "../lib/billing";
import { formatCount, formatDateTimeRange } from "../lib/format";
import { resourceOptionLabels } from "../lib/resource-option-labels";
import { ExportMenu } from "../components/export-menu";
import { useResources, resourcesKey } from "../api/resources";
import { overviewKey } from "../api/reports";

export type OperationsView = "incidents" | "maintenance";

export function OperationsPage({ view }: { view: OperationsView }) {
  const { activeTeam } = useAuth();
  const teamId = activeTeam!.id;
  const queryClient = useQueryClient();
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const billing = useBillingPlan();
  const maintenanceEntitled = useEntitlement("maintenance.windows");
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [notedIncident, setNotedIncident] = useState<Incident | null>(null);
  const [editingIncident, setEditingIncident] = useState<Incident | null>(null);
  const [editingMaintenance, setEditingMaintenance] = useState<MaintenanceWindow | null>(null);
  const [deleteMaintenance, setDeleteMaintenance] = useState<MaintenanceWindow | null>(null);
  const incidents = mimoriiApi().query.useInfiniteQuery(
    "get",
    "/incidents",
    { params: { query: { teamId, limit: 100, responseFormat: "detailed" } } },
    {
      pageParamName: "cursor",
      initialPageParam: "",
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      refetchInterval: 30_000,
    }
  );
  const maintenance = mimoriiApi().query.useInfiniteQuery(
    "get",
    "/maintenance-windows",
    { params: { query: { teamId, limit: 100 } } },
    {
      pageParamName: "cursor",
      initialPageParam: "",
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      refetchInterval: 30_000,
    }
  );
  const resources = useResources(teamId);
  useCreateIntent(resources.isSuccess && activeTeam!.role !== "viewer", () => {
    if (!resources.data?.length) return;
    if (view === "incidents") {
      setEditingIncident(null);
      setIncidentOpen(true);
    } else {
      setEditingMaintenance(null);
      setMaintenanceOpen(true);
    }
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["get", "/incidents"] }),
      queryClient.invalidateQueries({ queryKey: ["get", "/maintenance-windows"] }),
      queryClient.invalidateQueries({ queryKey: resourcesKey }),
      queryClient.invalidateQueries({ queryKey: [...overviewKey, teamId] }),
    ]);
  };

  const cancelMaintenance = useMutation({
    mutationFn: (maintenanceWindowId: string) =>
      mimoriiApi().client.POST("/maintenance-windows/{maintenanceWindowId}/cancel", {
        params: { path: { maintenanceWindowId } },
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Maintenance cancelled");
    },
    onError: (error) => toast.error(error.message),
  });
  const acknowledgeIncident = useMutation({
    mutationFn: (incidentId: string) =>
      mimoriiApi().client.POST("/incidents/{incidentId}/acknowledge", {
        params: { path: { incidentId } },
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Incident acknowledged");
    },
    onError: (error) => toast.error(error.message),
  });
  const removeMaintenance = useMutation({
    mutationFn: (maintenanceWindowId: string) =>
      mimoriiApi().client.DELETE("/maintenance-windows/{maintenanceWindowId}", {
        params: { path: { maintenanceWindowId } },
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Maintenance deleted");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setDeleteMaintenance(null),
  });

  if (incidents.isLoading || maintenance.isLoading || resources.isLoading || billing.isLoading) {
    return <LoadingState />;
  }
  if (incidents.isLoadingError || maintenance.isLoadingError || resources.isLoadingError) {
    return (
      <ErrorState
        retry={() => {
          void incidents.refetch();
          void maintenance.refetch();
          void resources.refetch();
        }}
      />
    );
  }

  const canManage = activeTeam!.role !== "viewer";
  const canDelete = activeTeam!.role === "owner" || activeTeam!.role === "admin";
  const incidentList = incidents.data?.pages.flatMap(detailedIncidents) ?? [];
  const activeIncidents = incidentList.filter((incident) => incident.status !== "resolved").length;
  const maintenanceWindows = maintenance.data?.pages.flatMap((page) => page.items) ?? [];
  const activeMaintenance = maintenanceWindows.filter(
    (window) => window.status === "active"
  ).length;
  const resourceNames = resourceOptionLabels(resources.data ?? []);
  const loggedResourceIds = activeTeam!.logsEnabled
    ? new Set(
        (resources.data ?? []).flatMap((resource) => (resource.logQuery ? [resource.id] : []))
      )
    : null;

  return (
    <div className="space-y-6">
      <div
        data-guide-page="operations-summary"
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
      >
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={activeIncidents ? "investigating" : "resolved"}>
            {formatCount(activeIncidents, "active incident")}
          </StatusBadge>
          <StatusBadge status={activeMaintenance ? "active" : "completed"}>
            {activeMaintenance} active maintenance
          </StatusBadge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view === "incidents" ? (
            <ExportMenu
              choices={[{ dataset: "incidents", label: "Incidents" }]}
              parameters={{ from: new Date(Date.now() - 90 * 86_400_000).toISOString() }}
            />
          ) : null}
          {canManage ? (
            view === "maintenance" && maintenanceEntitled === false ? (
              <UpgradeButton />
            ) : resources.data?.length ? (
              <Button
                variant="coral"
                onClick={() => {
                  if (view === "incidents") {
                    setEditingIncident(null);
                    setIncidentOpen(true);
                  } else {
                    setEditingMaintenance(null);
                    setMaintenanceOpen(true);
                  }
                }}
              >
                <Plus /> {view === "incidents" ? "Declare incident" : "Schedule maintenance"}
              </Button>
            ) : (
              <Button asChild variant="coral">
                <Link to={appRoutes.newResource}>
                  <Plus /> Add resource
                </Link>
              </Button>
            )
          ) : null}
        </div>
      </div>

      <SectionTabs
        label="Operations"
        items={[
          { label: "Incidents", to: appRoutes.incidents },
          { label: "Maintenance", to: appRoutes.maintenance },
        ]}
        className="w-fit lg:hidden"
      />

      <div data-guide-page="operations-content">
        {view === "incidents" ? (
          <IncidentList
            incidents={incidentList}
            hasMore={incidents.hasNextPage}
            onLoadMore={() => void incidents.fetchNextPage()}
            resourceNames={resourceNames}
            loggedResourceIds={loggedResourceIds}
            canManage={canManage}
            onEdit={(incident) => {
              setEditingIncident(incident);
              setIncidentOpen(true);
            }}
            onUpdate={setSelectedIncident}
            onNote={setNotedIncident}
            onAcknowledge={(incident) => acknowledgeIncident.mutate(incident.id)}
            acknowledgingId={acknowledgeIncident.isPending ? acknowledgeIncident.variables : null}
          />
        ) : (
          <MaintenanceList
            entitled={maintenanceEntitled !== false}
            windows={maintenanceWindows}
            hasMore={maintenance.hasNextPage}
            onLoadMore={() => void maintenance.fetchNextPage()}
            resourceNames={resourceNames}
            canManage={canManage}
            canDelete={canDelete}
            onEdit={(window) => {
              setEditingMaintenance(window);
              setMaintenanceOpen(true);
            }}
            onCancel={(id) => cancelMaintenance.mutate(id)}
            onDelete={setDeleteMaintenance}
          />
        )}
      </div>

      <IncidentDialog
        key={editingIncident?.id ?? "new-incident"}
        open={incidentOpen}
        onOpenChange={(open) => {
          setIncidentOpen(open);
          if (!open) setEditingIncident(null);
        }}
        incident={editingIncident}
        resources={resources.data ?? []}
        onSaved={refresh}
        teamId={teamId}
      />
      <IncidentUpdateDialog
        incident={selectedIncident}
        onOpenChange={(open) => !open && setSelectedIncident(null)}
        onSaved={refresh}
      />
      <IncidentNoteDialog
        key={notedIncident?.id ?? "no-incident"}
        incident={notedIncident}
        onOpenChange={(open) => !open && setNotedIncident(null)}
        onSaved={refresh}
      />
      <MaintenanceDialog
        key={editingMaintenance?.id ?? "new-maintenance"}
        open={maintenanceOpen}
        onOpenChange={(open) => {
          setMaintenanceOpen(open);
          if (!open) setEditingMaintenance(null);
        }}
        maintenance={editingMaintenance}
        resources={resources.data ?? []}
        onSaved={refresh}
        teamId={teamId}
      />
      <ConfirmationDialog
        open={Boolean(deleteMaintenance)}
        onOpenChange={(open) => {
          if (!open) setDeleteMaintenance(null);
        }}
        title={`Delete ${deleteMaintenance?.title ?? "maintenance window"}?`}
        confirmLabel="Delete maintenance"
        pending={removeMaintenance.isPending}
        onConfirm={() => {
          if (deleteMaintenance) removeMaintenance.mutate(deleteMaintenance.id);
        }}
      />
    </div>
  );
}

function MaintenanceList({
  entitled,
  windows,
  resourceNames,
  canManage,
  canDelete,
  hasMore,
  onLoadMore,
  onEdit,
  onCancel,
  onDelete,
}: {
  entitled: boolean;
  windows: MaintenanceWindow[];
  hasMore: boolean;
  onLoadMore: () => void;
  resourceNames: ReadonlyMap<string, string>;
  canManage: boolean;
  canDelete: boolean;
  onEdit: (window: MaintenanceWindow) => void;
  onCancel: (id: string) => void;
  onDelete: (window: MaintenanceWindow) => void;
}) {
  if (!windows.length) {
    return entitled ? (
      <EmptyState title="No maintenance windows" illustration="empty" />
    ) : (
      <UpgradeState title="Maintenance windows" />
    );
  }
  const statusOrder: Record<MaintenanceWindow["status"], number> = {
    active: 0,
    scheduled: 1,
    completed: 2,
    cancelled: 3,
  };
  const orderedWindows = windows.toSorted(
    (left, right) =>
      statusOrder[left.status] - statusOrder[right.status] ||
      (left.nextStartsAt ?? left.startsAt).localeCompare(right.nextStartsAt ?? right.startsAt)
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {orderedWindows.map((window) => (
        <Card key={window.id} className="p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
              <CalendarClock className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display font-bold">{window.title}</h3>
                <StatusBadge status={window.status} />
              </div>
              <p className="mt-2 text-sm text-muted">
                {formatDateTimeRange(
                  window.nextStartsAt ?? window.startsAt,
                  window.nextEndsAt ?? window.endsAt
                )}
              </p>
              <p className="mt-2 text-xs text-muted">
                {window.resources
                  .map((resource) => resourceNames.get(resource.id) ?? resource.name)
                  .join(", ")}
                {window.recurrence !== "none" ? ` · ${window.recurrence}` : ""}
              </p>
            </div>
          </div>
          {(canManage || canDelete) && window.status !== "cancelled" ? (
            <div className="mt-4 flex justify-end gap-2 border-t border-line pt-4">
              {canManage ? (
                <Button variant="ghost" size="sm" onClick={() => onEdit(window)}>
                  <Pencil /> Edit
                </Button>
              ) : null}
              {canDelete ? (
                <Button variant="ghost" size="sm" onClick={() => onDelete(window)}>
                  <Trash2 /> Delete
                </Button>
              ) : null}
              {canManage && (window.status === "scheduled" || window.status === "active") ? (
                <Button variant="danger" size="sm" onClick={() => onCancel(window.id)}>
                  <XCircle /> Cancel
                </Button>
              ) : null}
            </div>
          ) : null}
        </Card>
      ))}
      {hasMore ? (
        <Button
          variant="outline"
          className="justify-self-center lg:col-span-2"
          onClick={onLoadMore}
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}

function IncidentDialog({
  open,
  onOpenChange,
  incident,
  resources,
  onSaved,
  teamId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incident: Incident | null;
  resources: Resource[];
  onSaved: () => Promise<void>;
  teamId: string;
}) {
  const [resourceIds, setResourceIds] = useState<string[]>(
    incident?.resources.map((resource) => resource.id) ?? []
  );
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resourceIds.length) return toast.error("Select at least one resource");
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const startedAt = form.get("startedAt");
      const fields = {
        title: formText(form, "title"),
        impact: form.get("impact") as IncidentImpact,
        startedAt: typeof startedAt === "string" ? new Date(startedAt).toISOString() : undefined,
        resourceIds,
      };
      if (incident) {
        await mimoriiApi().client.PATCH("/incidents/{incidentId}", {
          params: { path: { incidentId: incident.id } },
          body: fields,
        });
      } else {
        await mimoriiApi().client.POST("/incidents", {
          body: {
            ...fields,
            teamId,
            status: "investigating",
            message: formText(form, "message"),
          },
        });
      }
      await onSaved();
      onOpenChange(false);
      toast.success(incident ? "Incident saved" : "Incident declared");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Incident could not be created");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title={incident ? "Edit incident" : "Declare incident"} />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="incident-title">Title</FieldLabel>
            <Input
              id="incident-title"
              name="title"
              defaultValue={incident?.title}
              required
              maxLength={160}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="incident-impact">Impact</FieldLabel>
            <Select id="incident-impact" name="impact" defaultValue={incident?.impact ?? "major"}>
              <option value="minor">Minor</option>
              <option value="major">Major</option>
              <option value="critical">Critical</option>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="incident-started">Started</FieldLabel>
            <Input
              id="incident-started"
              name="startedAt"
              type="datetime-local"
              defaultValue={localDateTime(new Date(incident?.startedAt ?? Date.now()))}
              required
            />
          </Field>
          <Field>
            <FieldLabel>Resources</FieldLabel>
            <ResourcePicker resources={resources} value={resourceIds} onChange={setResourceIds} />
          </Field>
          {!incident ? (
            <Field>
              <FieldLabel htmlFor="incident-message">Update</FieldLabel>
              <Textarea id="incident-message" name="message" required maxLength={2_000} />
            </Field>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="coral" disabled={saving}>
              {incident ? <Pencil /> : <Radio />}
              {incident ? "Save incident" : "Declare incident"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function IncidentUpdateDialog({
  incident,
  onOpenChange,
  onSaved,
}: {
  incident: Incident | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!incident) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await mimoriiApi().client.POST("/incidents/{incidentId}/updates", {
        params: { path: { incidentId: incident.id } },
        body: {
          status: form.get("status") as IncidentStatus,
          message: formText(form, "message"),
        },
      });
      await onSaved();
      onOpenChange(false);
      toast.success("Incident updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update could not be published");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(incident)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="Incident update" />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="incident-status">Status</FieldLabel>
            <Select
              id="incident-status"
              name="status"
              defaultValue={incident?.status ?? "identified"}
            >
              <option value="investigating">Investigating</option>
              <option value="identified">Identified</option>
              <option value="monitoring">Monitoring</option>
              <option value="resolved">Resolved</option>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="incident-update-message">Update</FieldLabel>
            <Textarea id="incident-update-message" name="message" maxLength={2_000} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="coral" disabled={saving}>
              <Send /> Publish update
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function IncidentNoteDialog({
  incident,
  onOpenChange,
  onSaved,
}: {
  incident: Incident | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!incident) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await mimoriiApi().client.POST("/incidents/{incidentId}/notes", {
        params: { path: { incidentId: incident.id } },
        body: { body: formText(form, "body") },
      });
      await onSaved();
      onOpenChange(false);
      toast.success("Note added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Note could not be added");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(incident)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="Add note" />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="incident-note">Note</FieldLabel>
            <Textarea id="incident-note" name="body" required maxLength={4_000} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="coral" disabled={saving}>
              <NotebookPen /> Add note
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MaintenanceDialog({
  open,
  onOpenChange,
  maintenance,
  resources,
  onSaved,
  teamId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  maintenance: MaintenanceWindow | null;
  resources: Resource[];
  onSaved: () => Promise<void>;
  teamId: string;
}) {
  const start = useMemo(
    () => localDateTime(new Date(maintenance?.startsAt ?? Date.now() + 60 * 60_000)),
    [maintenance]
  );
  const end = useMemo(
    () => localDateTime(new Date(maintenance?.endsAt ?? Date.now() + 2 * 60 * 60_000)),
    [maintenance]
  );
  const [resourceIds, setResourceIds] = useState<string[]>(
    maintenance?.resources.map((resource) => resource.id) ?? []
  );
  const [recurrence, setRecurrence] = useState<MaintenanceRecurrence>(
    maintenance?.recurrence ?? "none"
  );
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resourceIds.length) return toast.error("Select at least one resource");
    const form = new FormData(event.currentTarget);
    const startsAt = form.get("startsAt");
    const endsAt = form.get("endsAt");
    const recurrenceUntil = form.get("recurrenceUntil");
    if (typeof startsAt !== "string" || typeof endsAt !== "string") return;
    setSaving(true);
    try {
      const fields = {
        title: formText(form, "title"),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        recurrence,
        recurrenceUntil:
          recurrence === "none" || typeof recurrenceUntil !== "string" || !recurrenceUntil
            ? null
            : new Date(recurrenceUntil).toISOString(),
        suppressNotifications: form.get("suppressNotifications") === "on",
        resourceIds,
      };
      if (maintenance) {
        await mimoriiApi().client.PATCH("/maintenance-windows/{maintenanceWindowId}", {
          params: { path: { maintenanceWindowId: maintenance.id } },
          body: fields,
        });
      } else {
        await mimoriiApi().client.POST("/maintenance-windows", { body: { ...fields, teamId } });
      }
      await onSaved();
      onOpenChange(false);
      toast.success(maintenance ? "Maintenance saved" : "Maintenance scheduled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Maintenance could not be scheduled");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title={maintenance ? "Edit maintenance" : "Schedule maintenance"} />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="maintenance-name">Name</FieldLabel>
            <Input
              id="maintenance-name"
              name="title"
              defaultValue={maintenance?.title}
              required
              maxLength={120}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="maintenance-start">Starts</FieldLabel>
              <Input
                id="maintenance-start"
                name="startsAt"
                type="datetime-local"
                defaultValue={start}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="maintenance-end">Ends</FieldLabel>
              <Input
                id="maintenance-end"
                name="endsAt"
                type="datetime-local"
                defaultValue={end}
                required
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="maintenance-recurrence">Recurrence</FieldLabel>
              <Select
                id="maintenance-recurrence"
                value={recurrence}
                onChange={(event) => setRecurrence(event.target.value as MaintenanceRecurrence)}
              >
                <option value="none">None</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </Select>
            </Field>
            {recurrence !== "none" ? (
              <Field>
                <FieldLabel htmlFor="maintenance-until">Until</FieldLabel>
                <Input
                  id="maintenance-until"
                  name="recurrenceUntil"
                  type="datetime-local"
                  defaultValue={
                    maintenance?.recurrenceUntil
                      ? localDateTime(new Date(maintenance.recurrenceUntil))
                      : undefined
                  }
                />
              </Field>
            ) : null}
          </div>
          <Field>
            <FieldLabel>Resources</FieldLabel>
            <ResourcePicker resources={resources} value={resourceIds} onChange={setResourceIds} />
          </Field>
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              name="suppressNotifications"
              type="checkbox"
              defaultChecked={maintenance?.suppressNotifications ?? true}
              className="size-4 accent-violet-strong"
            />
            Suppress notifications
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="coral" disabled={saving}>
              {maintenance ? <Pencil /> : <Clock3 />}
              {maintenance ? "Save maintenance" : "Schedule maintenance"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function localDateTime(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
