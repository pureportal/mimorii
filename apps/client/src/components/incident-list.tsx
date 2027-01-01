import {
  Activity,
  ArrowUpRight,
  Hand,
  Logs,
  NotebookPen,
  Pencil,
  ScrollText,
  Send,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Incident } from "../api/client";
import { appRoutes } from "../lib/app-navigation";
import { formatCount, formatDuration, formatRelative } from "../lib/format";
import { IncidentLogsPanel } from "./incident-logs-panel";
import { EmptyState } from "./page-state";
import { StatusBadge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";

interface IncidentActions {
  canManage: boolean;
  acknowledgingId: string | null;
  onEdit: (incident: Incident) => void;
  onUpdate: (incident: Incident) => void;
  onAcknowledge: (incident: Incident) => void;
  onNote: (incident: Incident) => void;
}

export function IncidentList({
  incidents,
  resourceNames,
  loggedResourceIds,
  hasMore,
  onLoadMore,
  ...actions
}: IncidentActions & {
  incidents: Incident[];
  resourceNames: ReadonlyMap<string, string>;
  loggedResourceIds: ReadonlySet<string> | null;
  hasMore: boolean;
  onLoadMore: () => void;
}) {
  const [visibleCount, setVisibleCount] = useState(20);

  if (!incidents.length) return <EmptyState title="No incidents" illustration="empty" />;

  const visibleIncidents = incidents
    .toSorted(
      (left, right) =>
        Number(left.status === "resolved") - Number(right.status === "resolved") ||
        right.startedAt.localeCompare(left.startedAt)
    )
    .slice(0, visibleCount);

  return (
    <div className="grid gap-4">
      {visibleIncidents.map((incident) => (
        <IncidentCard
          key={incident.id}
          incident={incident}
          resourceNames={resourceNames}
          hasLogs={
            loggedResourceIds !== null &&
            (incident.logAlertRuleId !== null ||
              incident.resources.some((resource) => loggedResourceIds.has(resource.id)))
          }
          {...actions}
        />
      ))}
      {visibleIncidents.length < incidents.length || hasMore ? (
        <Button
          variant="outline"
          className="justify-self-center"
          onClick={() => {
            if (visibleCount + 20 > incidents.length && hasMore) onLoadMore();
            setVisibleCount((count) => count + 20);
          }}
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}

function IncidentCard({
  incident,
  resourceNames,
  hasLogs,
  canManage,
  acknowledgingId,
  onEdit,
  onUpdate,
  onAcknowledge,
  onNote,
}: IncidentActions & {
  incident: Incident;
  resourceNames: ReadonlyMap<string, string>;
  hasLogs: boolean;
}) {
  const latest = incident.updates[0];
  const [logsOpen, setLogsOpen] = useState(false);
  const open = incident.status !== "resolved";

  return (
    <article>
      <Card className="overflow-hidden">
        <CardHeader className="gap-5 pb-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-0 font-display text-lg font-bold">{incident.title}</h3>
              <StatusBadge status={incident.status} />
              <StatusBadge status={incident.impact} />
            </div>
            <p className="mt-2 min-h-[2lh] text-xs text-muted">
              {[
                incident.resources
                  .map((resource) => resourceNames.get(resource.id) ?? resource.name)
                  .join(", "),
                `Started ${formatRelative(incident.startedAt).toLowerCase()}`,
                incident.resolvedAt
                  ? `Lasted ${formatDuration(incident.durationSeconds)}`
                  : `Open for ${formatDuration(incident.durationSeconds)}`,
                incident.acknowledgedByName
                  ? `Acknowledged by ${incident.acknowledgedByName}`
                  : open
                    ? "Not acknowledged"
                    : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>

          <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
            {canManage && open && !incident.acknowledgedAt ? (
              <Button
                variant="coral"
                size="sm"
                disabled={acknowledgingId === incident.id}
                onClick={() => onAcknowledge(incident)}
              >
                <Hand /> Acknowledge
              </Button>
            ) : null}
            {incident.checkId && incident.checkName ? (
              <Button asChild variant="outline" size="sm" className="max-w-full justify-start">
                <Link
                  to={appRoutes.check(incident.checkId)}
                  aria-label={`Open check ${incident.checkName}`}
                >
                  <Activity />
                  <span className="text-muted">Check</span>
                  <span className="max-w-48 truncate">{incident.checkName}</span>
                  <ArrowUpRight className="shrink-0" />
                </Link>
              </Button>
            ) : null}
            {incident.logAlertRuleId && incident.logAlertRuleName ? (
              <Button asChild variant="outline" size="sm" className="max-w-full justify-start">
                <Link
                  to={appRoutes.logAlert(incident.logAlertRuleId)}
                  aria-label={`Open log alert rule ${incident.logAlertRuleName}`}
                >
                  <ScrollText />
                  <span className="text-muted">Log alert</span>
                  <span className="max-w-48 truncate">{incident.logAlertRuleName}</span>
                  <ArrowUpRight className="shrink-0" />
                </Link>
              </Button>
            ) : null}
            {hasLogs ? (
              <Button
                variant="outline"
                size="sm"
                className={logsOpen ? "border-lavender bg-lavender-soft" : undefined}
                aria-expanded={logsOpen}
                onClick={() => setLogsOpen((expanded) => !expanded)}
              >
                <Logs /> Logs
              </Button>
            ) : null}
            {canManage ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => onEdit(incident)}>
                  <Pencil /> Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onNote(incident)}>
                  <NotebookPen /> Note
                </Button>
                {open ? (
                  <Button variant="outline" size="sm" onClick={() => onUpdate(incident)}>
                    <Send /> Update
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        </CardHeader>

        {logsOpen ? (
          <CardContent className="h-96 overflow-y-auto border-t border-line p-4 [scrollbar-gutter:stable] [scrollbar-width:thin] sm:px-5">
            <IncidentLogsPanel incident={incident} />
          </CardContent>
        ) : null}

        {latest ? (
          <CardContent className="border-t border-line bg-ink/[.015] p-4 sm:px-5">
            <div className="grid gap-1.5">
              {latest.message ? <p className="text-sm leading-6">{latest.message}</p> : null}
              <p className="text-xs text-muted">{formatRelative(latest.createdAt)}</p>
            </div>
            {incident.updates.length > 1 ? (
              <details className="mt-3 border-t border-line pt-3">
                <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-ink">
                  {formatCount(incident.updates.length - 1, "earlier update")}
                </summary>
                <div className="mt-3 grid gap-3 border-l border-line pl-4">
                  {incident.updates.slice(1).map((update) => (
                    <div key={update.id}>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={update.status} />
                        <span className="text-xs text-muted">
                          {formatRelative(update.createdAt)}
                        </span>
                      </div>
                      {update.message ? <p className="mt-1 text-sm">{update.message}</p> : null}
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </CardContent>
        ) : null}

        {incident.notes.length ? (
          <CardContent className="grid gap-3 border-t border-line p-4 sm:px-5">
            <h4 className="text-xs font-semibold text-muted">Notes</h4>
            {incident.notes.map((note) => (
              <div key={note.id} className="grid gap-1">
                <p className="whitespace-pre-line text-sm leading-6">{note.body}</p>
                <p className="text-xs text-muted">
                  {[note.authorName, formatRelative(note.createdAt)].filter(Boolean).join(" · ")}
                </p>
              </div>
            ))}
          </CardContent>
        ) : null}
      </Card>
    </article>
  );
}
