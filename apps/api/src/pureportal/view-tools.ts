import { logQueryLimits } from "@mimorii/contracts";
import { id, timestamp } from "@pureportal/api";
import { defineTool } from "@pureportal/server";
import * as z from "zod";
import { incidentSummary } from "../contract/incidents.js";
import { logEntry } from "../contract/logs.js";
import { overview, type Overview } from "../contract/reports.js";
import { teamId } from "../contract/shared.js";
import { INCIDENT_CARD_URI, LOG_EXPLORER_URI, STATUS_OVERVIEW_URI } from "./views.js";

const LOG_PAGE_SIZE = 100;
const DEFAULT_LOG_RANGE_MS = 3_600_000;

const activeIncident = incidentSummary.pick({ id: true, title: true, status: true, webUrl: true });
const incidentCard = incidentSummary.pick({
  id: true,
  title: true,
  status: true,
  impact: true,
  startedAt: true,
  acknowledgedAt: true,
  acknowledgedByName: true,
  webUrl: true,
});

type ActiveIncident = z.infer<typeof activeIncident>;
type IncidentCard = z.infer<typeof incidentCard>;
type LogPage = { items: z.infer<typeof logEntry>[]; nextCursor: string | null };

export const showStatusOverview = defineTool({
  name: "show_status_overview",
  title: "Show status overview",
  description:
    "Shows a team's monitoring status as an interactive dashboard: monitor counts by state, uptime, latency, breached objectives, a status history and the active incidents. Use get_team_overview for the numbers alone.",
  area: "reports",
  synonyms: ["dashboard", "status board", "team health"],
  input: z.strictObject({ teamId }),
  output: overview.extend({ incidents: z.array(activeIncident).max(5) }),
  readOnly: true,
  idempotent: true,
  viewUri: STATUS_OVERVIEW_URI,
  async handler(input, context) {
    const [summary, active] = await Promise.all([
      context.call<Overview>("get_team_overview", { teamId: input.teamId }),
      context.call<{ items: ActiveIncident[] }>("search_incidents", {
        teamId: input.teamId,
        status: "active",
        limit: 5,
      }),
    ]);
    return {
      ...summary,
      incidents: active.items.map(({ id, title, status, webUrl }) => ({
        id,
        title,
        status,
        webUrl,
      })),
    };
  },
  summary: (output) =>
    [
      `${output.passing} passing, ${output.warning + output.critical} degraded, ${output.down} down.`,
      `Uptime ${output.uptime24h ?? "unknown"} % over 24 hours, ${output.uptime30d ?? "unknown"} % over 30 days.`,
      `${output.openIncidents} open incidents${output.incidents.length > 0 ? `: ${output.incidents.map((incident) => `${incident.title} (${incident.status})`).join(", ")}` : ""}.`,
      `${output.breachedObjectives} breached objectives.`,
    ].join(" "),
});

export const showIncident = defineTool({
  name: "show_incident",
  title: "Show incident",
  description:
    "Shows one incident as a card with its status, impact, start and acknowledgement, where the user can acknowledge it. Use get_incident for its updates, notes and resources. Find incidents with search_incidents.",
  area: "incidents",
  synonyms: ["incident card"],
  input: z.strictObject({
    incidentId: id.describe("Incident ID. Find incidents with search_incidents."),
  }),
  output: incidentCard,
  readOnly: true,
  idempotent: true,
  viewUri: INCIDENT_CARD_URI,
  async handler(input, context) {
    const incident = await context.call<IncidentCard>("get_incident", {
      incidentId: input.incidentId,
    });
    return incidentCard.parse(incident);
  },
  summary: (output) =>
    `${output.title}: ${output.status}, ${output.impact} impact, started ${output.startedAt}, ${output.acknowledgedAt ? `acknowledged by ${output.acknowledgedByName ?? "a team member"} at ${output.acknowledgedAt}` : "not acknowledged"}. ${output.webUrl}`,
});

export const showLogs = defineTool({
  name: "show_logs",
  title: "Show logs",
  description:
    "Shows a team's log entries in an interactive explorer where the user can change the query and page through older entries. Use search_logs to read entries yourself.",
  area: "logs",
  synonyms: ["log explorer", "tail logs"],
  input: z.strictObject({
    teamId,
    query: z
      .string()
      .max(logQueryLimits.queryLength)
      .optional()
      .describe('Log query, for example {service="api"} |= "timeout". Empty matches everything.'),
    from: timestamp.optional().describe("Start of the range. Defaults to one hour before to."),
    to: timestamp.optional().describe("End of the range. Defaults to now."),
  }),
  output: z.object({
    teamId: id,
    query: z.string(),
    from: timestamp,
    to: timestamp,
    items: z.array(logEntry),
    nextCursor: z.string().nullable(),
  }),
  readOnly: true,
  idempotent: true,
  viewUri: LOG_EXPLORER_URI,
  async handler(input, context) {
    const to = input.to ?? new Date().toISOString();
    const from = input.from ?? new Date(Date.parse(to) - DEFAULT_LOG_RANGE_MS).toISOString();
    const query = input.query ?? "";
    const page = await context.call<LogPage>("search_logs", {
      teamId: input.teamId,
      query,
      from,
      to,
      limit: LOG_PAGE_SIZE,
    });
    return { teamId: input.teamId, query, from, to, ...page };
  },
});
