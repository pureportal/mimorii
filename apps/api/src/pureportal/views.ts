import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { ViewDefinition } from "@pureportal/server";

export const STATUS_OVERVIEW_URI = "ui://mimorii/status-overview";
export const INCIDENT_CARD_URI = "ui://mimorii/incident-card";
export const LOG_EXPLORER_URI = "ui://mimorii/log-explorer";

function bundle(name: string): () => Promise<string> {
  const path = fileURLToPath(import.meta.resolve(`@mimorii/mcp-views/${name}.html`));
  return () => readFile(path, "utf8");
}

export const mimoriiViews: ViewDefinition[] = [
  {
    name: "status_overview",
    uri: STATUS_OVERVIEW_URI,
    title: "Status overview",
    description: "Monitor states, uptime, latency and active incidents of one team.",
    html: bundle("status-overview"),
  },
  {
    name: "incident_card",
    uri: INCIDENT_CARD_URI,
    title: "Incident",
    description: "One incident with its status, impact and acknowledgement.",
    html: bundle("incident-card"),
  },
  {
    name: "log_explorer",
    uri: LOG_EXPLORER_URI,
    title: "Logs",
    description: "Searchable, pageable log entries of one team.",
    html: bundle("log-explorer"),
  },
];
