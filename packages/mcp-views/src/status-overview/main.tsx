import { useState } from "react";
import { formatMilliseconds, formatPercent } from "../shared/format";
import { FullscreenButton } from "../shared/fullscreen-button";
import { IncidentStatusBadge } from "../shared/incident-status";
import { mount } from "../shared/mount";
import { callTool, useView } from "../shared/use-view";
import { StatusStrip } from "./status-strip";
import type { StatusOverview } from "./types";
import "./status-overview.css";

function StatusOverviewView() {
  const { app, data, input, context, failed, setData } = useView<StatusOverview>(
    "status-overview",
    ["inline", "fullscreen"]
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const locale = context.locale;
  const canRefresh = app !== null && typeof input["teamId"] === "string";

  async function refresh() {
    if (!app) return;
    setRefreshing(true);
    setError("");
    try {
      setData(
        await callTool<StatusOverview>(app, "show_status_overview", { teamId: input["teamId"] })
      );
    } catch {
      setError("Couldn’t refresh. Try again.");
    } finally {
      setRefreshing(false);
    }
  }

  const tiles = data
    ? [
        { label: "Passing", value: String(data.passing) },
        { label: "Degraded", value: String(data.warning + data.critical) },
        { label: "Down", value: String(data.down) },
        { label: "Open incidents", value: String(data.openIncidents) },
        { label: "Uptime 24 h", value: formatPercent(data.uptime24h, locale) },
        { label: "Uptime 30 days", value: formatPercent(data.uptime30d, locale) },
        { label: "Average latency", value: formatMilliseconds(data.averageLatencyMs, locale) },
        { label: "Breached objectives", value: String(data.breachedObjectives) },
      ]
    : [];

  return (
    <main className="view">
      <header className="bar">
        <h1>Status overview</h1>
        <div className="actions">
          {canRefresh ? (
            <button type="button" onClick={() => void refresh()} disabled={refreshing}>
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          ) : null}
          <FullscreenButton app={app} context={context} />
        </div>
      </header>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {failed && !data ? <p className="error">Couldn’t load the status overview.</p> : null}
      {data ? (
        <>
          <section className="tiles" aria-label="Summary">
            {tiles.map((tile) => (
              <div key={tile.label} className="tile">
                <span className="muted">{tile.label}</span>
                <span className="tile-value">{tile.value}</span>
              </div>
            ))}
          </section>
          {data.statusTimeline.length > 0 ? (
            <section className="section">
              <h2>Status history</h2>
              <StatusStrip buckets={data.statusTimeline} locale={locale} />
            </section>
          ) : null}
          <section className="section">
            <h2>Active incidents</h2>
            {data.incidents.length === 0 ? (
              <p className="muted">None</p>
            ) : (
              <ul className="incidents">
                {data.incidents.map((incident) => (
                  <li key={incident.id} className="incident">
                    <span className="incident-title">{incident.title}</span>
                    <IncidentStatusBadge status={incident.status} />
                    <button
                      type="button"
                      onClick={() => void app?.openLink({ url: incident.webUrl })}
                    >
                      Open
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : failed ? null : (
        <div className="skeleton" aria-busy="true" />
      )}
    </main>
  );
}

mount(<StatusOverviewView />);
