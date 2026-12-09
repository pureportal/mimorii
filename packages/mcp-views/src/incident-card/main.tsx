import type { IncidentImpact, IncidentStatus } from "@mimorii/contracts";
import { useState } from "react";
import { capitalize, formatDateTime } from "../shared/format";
import { IncidentStatusBadge } from "../shared/incident-status";
import { mount } from "../shared/mount";
import { callTool, useView } from "../shared/use-view";
import "./incident-card.css";

interface IncidentCard {
  id: string;
  title: string;
  status: IncidentStatus;
  impact: IncidentImpact;
  startedAt: string;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  webUrl: string;
}

function IncidentCardView() {
  const { app, data, context, failed, setData } = useView<IncidentCard>("incident-card", [
    "inline",
  ]);
  const [acknowledging, setAcknowledging] = useState(false);
  const [error, setError] = useState("");
  const locale = context.locale;

  async function acknowledge(incident: IncidentCard) {
    if (!app) return;
    setAcknowledging(true);
    setError("");
    try {
      await callTool(app, "run_write_operation", {
        operation: "acknowledge_incident",
        input: { incidentId: incident.id },
      });
      setData(await callTool<IncidentCard>(app, "show_incident", { incidentId: incident.id }));
      await app.updateModelContext({
        content: [
          { type: "text", text: `The user acknowledged the incident "${incident.title}".` },
        ],
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t acknowledge. Try again.");
    } finally {
      setAcknowledging(false);
    }
  }

  if (!data) {
    return (
      <main className="view">
        {failed ? (
          <p className="error">Couldn’t load the incident.</p>
        ) : (
          <div className="skeleton" aria-busy="true" />
        )}
      </main>
    );
  }

  const canAcknowledge = app !== null && data.acknowledgedAt === null && data.status !== "resolved";
  return (
    <main className="view">
      <header className="bar">
        <h1>{data.title}</h1>
        <IncidentStatusBadge status={data.status} />
      </header>
      <dl className="facts">
        <div>
          <dt>Impact</dt>
          <dd>{capitalize(data.impact)}</dd>
        </div>
        <div>
          <dt>Started</dt>
          <dd>{formatDateTime(data.startedAt, locale)}</dd>
        </div>
        <div>
          <dt>Acknowledged</dt>
          <dd>
            {data.acknowledgedAt
              ? `${data.acknowledgedByName ?? "Yes"}, ${formatDateTime(data.acknowledgedAt, locale)}`
              : "No"}
          </dd>
        </div>
      </dl>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="actions">
        {canAcknowledge ? (
          <button
            type="button"
            className="primary"
            onClick={() => void acknowledge(data)}
            disabled={acknowledging}
          >
            {acknowledging ? "Acknowledging…" : "Acknowledge"}
          </button>
        ) : null}
        <button type="button" onClick={() => void app?.openLink({ url: data.webUrl })}>
          Open in Mimorii
        </button>
      </div>
    </main>
  );
}

mount(<IncidentCardView />);
