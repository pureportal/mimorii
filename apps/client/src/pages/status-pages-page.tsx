import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, ExternalLink, Globe2, Pencil, Plus, Radio, Trash2, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { EmptyState, ErrorState, LoadingState } from "../components/page-state";
import { UpgradeNotice } from "../components/upgrade";
import { ResourcePicker } from "../components/resource-picker";
import { StatusBadgeDialog } from "../components/status-badge-dialog";
import { StatusBadge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "../components/ui/dialog";
import { Field, FieldLabel } from "../components/ui/field";
import { Input, Textarea } from "../components/ui/input";
import { SwapLabel } from "../components/ui/swap-label";
import { api, jsonBody } from "../lib/api";
import { appRoutes } from "../lib/app-navigation";
import { cn } from "../lib/cn";
import { useCreateIntent } from "../lib/create-intent";
import { useAuth } from "../lib/auth";
import { useBillingPlan, useEntitlement, useWithinLimit } from "../lib/billing";
import { formatCount } from "../lib/format";
import { slugify } from "../lib/slug";
import { statusPagePath } from "../lib/status-page-links";
import { useResources } from "../api/resources";
import type { Resource, StatusPage, StatusPageSubscriber } from "../api/client";
import { statusPagesKey, useStatusPageSubscribers, useStatusPages } from "../api/status-pages";

export function StatusPagesPage() {
  const { activeTeam } = useAuth();
  const teamId = activeTeam!.id;
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selected, setSelected] = useState<StatusPage | null>(null);
  const [subscribersPage, setSubscribersPage] = useState<StatusPage | null>(null);
  const [deletePage, setDeletePage] = useState<StatusPage | null>(null);
  const [badgePage, setBadgePage] = useState<StatusPage | null>(null);
  const pages = useStatusPages(teamId);
  const resources = useResources(teamId);
  const billing = useBillingPlan();
  const canCreate = useWithinLimit("statuspages.count", pages.data?.length);
  useCreateIntent(
    resources.isSuccess && (activeTeam!.role === "owner" || activeTeam!.role === "admin"),
    () => {
      if (!resources.data?.length || canCreate === false) return;
      setSelected(null);
      setDialogOpen(true);
    }
  );
  const refresh = () => queryClient.invalidateQueries({ queryKey: [...statusPagesKey, teamId] });
  const toggle = useMutation({
    mutationFn: (page: StatusPage) =>
      api(`/v1/status-pages/${page.id}`, {
        method: "PATCH",
        ...jsonBody({ published: !page.published }),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Status page updated");
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/v1/status-pages/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await refresh();
      toast.success("Status page deleted");
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setDeletePage(null),
  });

  if (pages.isLoading || resources.isLoading || billing.isLoading) return <LoadingState />;
  if (pages.isLoadingError || resources.isLoadingError) {
    return (
      <ErrorState
        retry={() => {
          void pages.refetch();
          void resources.refetch();
        }}
      />
    );
  }
  const canManage = activeTeam!.role === "owner" || activeTeam!.role === "admin";

  return (
    <div className="space-y-6">
      <div
        data-guide-page="status-pages-summary"
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
      >
        <p className="text-sm text-muted">{formatCount(pages.data?.length ?? 0, "page")}</p>
        {canManage ? (
          canCreate === false ? (
            <UpgradeNotice />
          ) : resources.data?.length ? (
            <Button
              variant="coral"
              onClick={() => {
                setSelected(null);
                setDialogOpen(true);
              }}
            >
              <Plus /> Create status page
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

      <div data-guide-page="status-pages-content">
        {pages.data?.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {pages.data.map((page) => (
              <Card key={page.id} className="p-5">
                <div className="flex items-start gap-3">
                  <span className="grid size-11 place-items-center rounded-xl bg-lavender-soft text-violet-strong">
                    <Globe2 className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-bold">{page.title}</h3>
                      <StatusBadge status={page.published ? "operational" : "paused"}>
                        {page.published ? "Published" : "Draft"}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 truncate text-sm text-muted">
                      {statusPagePath(page.id, page.slug)}
                    </p>
                    <div className="mt-3 flex gap-4 text-xs text-muted">
                      <span className="flex items-center gap-1.5">
                        <Radio className="size-3.5" />{" "}
                        {formatCount(page.resourceIds.length, "component")}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Users className="size-3.5" />{" "}
                        {formatCount(page.subscriberCount, "subscriber")}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                  {page.published ? (
                    <Button asChild variant="ghost" size="sm">
                      <Link to={statusPagePath(page.id, page.slug)} target="_blank">
                        <ExternalLink /> Open
                      </Link>
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" disabled>
                      <ExternalLink /> Open
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!page.published}
                    onClick={() => setBadgePage(page)}
                  >
                    <BadgeCheck /> Badge
                  </Button>
                  {canManage ? (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => setSubscribersPage(page)}>
                        <Users /> Subscribers
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => toggle.mutate(page)}>
                        <SwapLabel
                          value={page.published ? "unpublish" : "publish"}
                          options={{ publish: "Publish", unpublish: "Unpublish" }}
                        />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelected(page);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil /> Edit
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => setDeletePage(page)}>
                        <Trash2 /> Delete
                      </Button>
                    </>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState title="No status pages" illustration="empty" />
        )}
      </div>

      <StatusPageDialog
        key={selected?.id ?? "new"}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        page={selected}
        resources={resources.data ?? []}
        teamId={teamId}
        onSaved={refresh}
      />
      <StatusBadgeDialog
        page={badgePage}
        onOpenChange={(open) => {
          if (!open) setBadgePage(null);
        }}
      />
      <SubscribersDialog
        page={subscribersPage}
        onOpenChange={(open) => {
          if (!open) setSubscribersPage(null);
        }}
        onChanged={refresh}
      />
      <ConfirmationDialog
        open={Boolean(deletePage)}
        onOpenChange={(open) => {
          if (!open) setDeletePage(null);
        }}
        title={`Delete ${deletePage?.title ?? "status page"}?`}
        confirmLabel="Delete status page"
        pending={remove.isPending}
        onConfirm={() => {
          if (deletePage) remove.mutate(deletePage.id);
        }}
      />
    </div>
  );
}

function SubscribersDialog({
  page,
  onOpenChange,
  onChanged,
}: {
  page: StatusPage | null;
  onOpenChange: (open: boolean) => void;
  onChanged: () => Promise<unknown>;
}) {
  const [subscriberToRemove, setSubscriberToRemove] = useState<StatusPageSubscriber | null>(null);
  const [removing, setRemoving] = useState(false);
  const subscribers = useStatusPageSubscribers(page?.id);

  async function removeSubscriber(subscriber: StatusPageSubscriber) {
    if (!page) return;
    setRemoving(true);
    try {
      await api(`/v1/status-pages/${page.id}/subscribers/${subscriber.id}`, {
        method: "DELETE",
      });
      await subscribers.refetch();
      await onChanged();
      toast.success("Subscriber removed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Subscriber could not be removed");
    } finally {
      setRemoving(false);
      setSubscriberToRemove(null);
    }
  }

  return (
    <>
      <Dialog open={Boolean(page)} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader title="Subscribers" />
          {subscribers.isLoading ? (
            <LoadingState />
          ) : subscribers.isLoadingError ? (
            <ErrorState retry={() => void subscribers.refetch()} />
          ) : subscribers.data?.length ? (
            <div className="max-h-[55vh] space-y-2 overflow-y-auto">
              {subscribers.data.map((subscriber) => (
                <div
                  key={subscriber.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{subscriber.email}</p>
                    <p className="mt-0.5 text-xs capitalize text-muted">{subscriber.status}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => setSubscriberToRemove(subscriber)}
                  >
                    <Trash2 /> Remove
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No subscribers" />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmationDialog
        open={Boolean(subscriberToRemove)}
        onOpenChange={(open) => {
          if (!open) setSubscriberToRemove(null);
        }}
        title={`Remove ${subscriberToRemove?.email ?? "subscriber"}?`}
        confirmLabel="Remove subscriber"
        pending={removing}
        onConfirm={() => {
          if (subscriberToRemove) void removeSubscriber(subscriberToRemove);
        }}
      />
    </>
  );
}

function StatusPageDialog({
  open,
  onOpenChange,
  page,
  resources,
  teamId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  page: StatusPage | null;
  resources: Resource[];
  teamId: string;
  onSaved: () => Promise<unknown>;
}) {
  const [resourceIds, setResourceIds] = useState(page?.resourceIds ?? []);
  const [accentColor, setAccentColor] = useState(page?.accentColor ?? null);
  const branding =
    useEntitlement("statuspages.unlimited") !== false ||
    Boolean(page?.accentColor || page?.websiteUrl || page?.showLogo);
  const [slug, setSlug] = useState(page?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(page));
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resourceIds.length) return toast.error("Select at least one resource");
    const form = new FormData(event.currentTarget);
    const text = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value : "";
    };
    setSaving(true);
    try {
      await api(`/v1/status-pages${page ? `/${page.id}` : ""}`, {
        method: page ? "PATCH" : "POST",
        ...jsonBody({
          ...(page ? {} : { teamId }),
          title: form.get("name"),
          slug: form.get("slug"),
          resourceIds,
          published: form.get("published") === "on",
          showUptime: form.get("showUptime") === "on",
          description: text("description"),
          ...(branding
            ? {
                showLogo: form.get("showLogo") === "on",
                websiteUrl: text("websiteUrl").trim() || null,
                accentColor,
              }
            : {}),
        }),
      });
      await onSaved();
      onOpenChange(false);
      toast.success(page ? "Status page updated" : "Status page created");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Status page could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title={page ? "Edit status page" : "Create status page"} />
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="status-page-name">Name</FieldLabel>
            <Input
              id="status-page-name"
              name="name"
              defaultValue={page?.title}
              onChange={(event) => {
                if (!slugTouched) setSlug(slugify(event.target.value));
              }}
              required
              maxLength={100}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="status-page-slug">Address</FieldLabel>
            <Input
              id="status-page-slug"
              name="slug"
              value={slug}
              onChange={(event) => {
                setSlugTouched(true);
                setSlug(event.target.value.toLowerCase());
              }}
              placeholder="service-status"
              required
              minLength={3}
              maxLength={80}
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="status-page-description">Description</FieldLabel>
            <Textarea
              id="status-page-description"
              name="description"
              defaultValue={page?.description}
              maxLength={280}
              className="min-h-16"
            />
          </Field>
          {branding ? (
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
              <Field>
                <FieldLabel htmlFor="status-page-website">Website</FieldLabel>
                <Input
                  id="status-page-website"
                  name="websiteUrl"
                  type="url"
                  placeholder="https://"
                  defaultValue={page?.websiteUrl ?? ""}
                  maxLength={500}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="status-page-accent">Accent</FieldLabel>
                <div className="flex h-11 items-center gap-2">
                  <input
                    id="status-page-accent"
                    type="color"
                    value={accentColor ?? "#a892ff"}
                    onChange={(event) => setAccentColor(event.target.value.toLowerCase())}
                    className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-surface p-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={cn(!accentColor && "invisible")}
                    onClick={() => setAccentColor(null)}
                  >
                    Reset
                  </Button>
                </div>
              </Field>
            </div>
          ) : (
            <Field>
              <FieldLabel>Branding</FieldLabel>
              <div>
                <UpgradeNotice size="sm" />
              </div>
            </Field>
          )}
          <Field>
            <FieldLabel>Components</FieldLabel>
            <ResourcePicker resources={resources} value={resourceIds} onChange={setResourceIds} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-3 text-sm font-medium">
              <input
                name="published"
                type="checkbox"
                defaultChecked={page?.published}
                className="size-4 accent-violet-strong"
              />
              Published
            </label>
            <label className="flex items-center gap-3 text-sm font-medium">
              <input
                name="showUptime"
                type="checkbox"
                defaultChecked={page?.showUptime ?? true}
                className="size-4 accent-violet-strong"
              />
              Show uptime
            </label>
            {branding ? (
              <label className="flex items-center gap-3 text-sm font-medium">
                <input
                  name="showLogo"
                  type="checkbox"
                  defaultChecked={page?.showLogo ?? true}
                  className="size-4 accent-violet-strong"
                />
                Show team logo
              </label>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="coral" disabled={saving}>
              {page ? "Save status page" : "Create status page"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
