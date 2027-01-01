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

  const tiles = [
    { label: "Passing", value: data?.passing },
    { label: "Degraded", value: data && data.warning + data.critical },
    { label: "Down", value: data?.down },
    { label: "Open incidents", value: data?.openIncidents },
    { label: "Uptime 24 h", value: data && formatPercent(data.uptime24h, locale) },
    { label: "Uptime 30 days", value: data && formatPercent(data.uptime30d, locale) },
    { label: "Average latency", value: data && formatMilliseconds(data.averageLatencyMs, locale) },
    { label: "Breached objectives", value: data?.breachedObjectives },
  ];

  return (
    <main className="view">
      <header className="bar">
        <h1>Status overview</h1>
        <p className="error refresh-error" role="alert">
          {error}
        </p>
        <div className="actions">
          {canRefresh ? (
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              aria-busy={refreshing}
            >
              Refresh
            </button>
          ) : null}
          <FullscreenButton app={app} context={context} />
        </div>
      </header>
      {data || !failed ? (
        <section className="tiles" aria-label="Summary" aria-busy={!data}>
          {tiles.map((tile) => (
            <div key={tile.label} className="tile">
              <span className="muted">{tile.label}</span>
              <span className="tile-value">{tile.value}</span>
            </div>
          ))}
        </section>
      ) : null}
      {data ? (
        <>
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
      ) : failed ? (
        <p className="error">Couldn’t load the status overview.</p>
      ) : (
        <div className="skeleton overview-placeholder" aria-busy="true" />
      )}
    </main>
  );
}

mount(<StatusOverviewView />);
