import {
  cursorQuery,
  entity,
  id,
  operation,
  page,
  responseFormat,
  timestamp,
} from "@pureportal/api";
import { incidentImpacts, incidentStatuses } from "@mimorii/contracts";
import * as z from "zod";
import { name, reference, teamId, untrustedText } from "./shared.js";

const TAG = "Incidents";
const AREA = "incidents";
const FIND = "Find incidents with search_incidents.";

const impact = z.enum(incidentImpacts);
const status = z.enum(incidentStatuses);
const openStatus = z.enum(["investigating", "identified", "monitoring"]);
const message = z.string().trim().min(1).max(2_000);

export const incidentUpdate = z.object({
  id,
  status,
  message: untrustedText(2_000),
  createdByName: z.string().max(200).nullable(),
  createdAt: timestamp,
});

export const incidentNote = z.object({
  id,
  body: untrustedText(4_000),
  authorName: z.string().max(200).nullable(),
  createdAt: timestamp,
});

const incidentFields = {
  teamId: id,
  source: z.enum(["automatic", "manual"]),
  impact,
  status,
  startedAt: timestamp,
  acknowledgedAt: timestamp.nullable(),
  acknowledgedByName: z.string().max(200).nullable(),
  resolvedAt: timestamp.nullable(),
  durationSeconds: z.number().int().min(0),
  resources: z.array(reference).max(200),
};

export const incidentSummary = entity(incidentFields);

export const incident = entity({
  ...incidentFields,
  checkId: id.nullable(),
  checkName: name.nullable(),
  heartbeatId: id.nullable(),
  logAlertRuleId: id.nullable(),
  logAlertRuleName: name.nullable(),
  updates: z.array(incidentUpdate).max(500),
  notes: z.array(incidentNote).max(500),
});

const title = z.string().trim().min(1).max(160);
const resourceIds = z.array(id).min(1).max(200);

const createIncidentInput = z.object({
  teamId,
  title,
  impact,
  resourceIds,
  startedAt: timestamp.optional(),
  message,
  status: openStatus.optional(),
});
const updateIncidentInput = z.object({
  incidentId: id,
  title: title.optional(),
  impact: impact.optional(),
  resourceIds: resourceIds.optional(),
  startedAt: timestamp.optional(),
});
const incidentUpdateInput = z.object({
  incidentId: id,
  status,
  message: z.string().trim().max(2_000),
});
const incidentNoteInput = z.object({ incidentId: id, body: z.string().trim().min(1).max(4_000) });

export type CreateIncidentInput = Omit<z.infer<typeof createIncidentInput>, "teamId">;
export type UpdateIncidentInput = Omit<z.infer<typeof updateIncidentInput>, "incidentId">;
export type IncidentUpdateInput = Omit<z.infer<typeof incidentUpdateInput>, "incidentId">;

export const incidentsContract = {
  search: operation({
    method: "GET",
    path: "/incidents",
    operationId: "search_incidents",
    summary: "Search incidents",
    description:
      "Lists a team's incidents, newest first. Filter by status (active or resolved) or by words in the title. Use get_incident for the timeline of updates and notes.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["outages", "downtime", "problems", "alerts"],
  })
    .input(
      z.object({
        teamId,
        status: z.enum(["active", "resolved"]).optional(),
        query: z.string().max(200).optional(),
        ...cursorQuery,
        responseFormat,
      })
    )
    .output(page(z.union([incident, incidentSummary]))),
  get: operation({
    method: "GET",
    path: "/incidents/{incidentId}",
    operationId: "get_incident",
    summary: "Get an incident",
    description: `Reads one incident with its affected resources, public updates and internal notes. ${FIND}`,
    tag: TAG,
    area: AREA,
    mcp: "tool",
  })
    .input(z.object({ incidentId: id }))
    .output(incident),
  create: operation({
    method: "POST",
    path: "/incidents",
    operationId: "create_incident",
    summary: "Open an incident",
    description:
      "Opens an incident for one or more resources and notifies the team. The message is the first public update. Find resource IDs with search_resources.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    successStatus: 201,
    scope: "mcp:execute",
    confirm: true,
    synonyms: ["report outage", "declare incident"],
  })
    .input(createIncidentInput)
    .output(incident),
  update: operation({
    method: "PATCH",
    path: "/incidents/{incidentId}",
    operationId: "update_incident",
    summary: "Update an incident",
    description:
      "Changes the title, impact, affected resources or start time of an incident. Use add_incident_update to change its status.",
    tag: TAG,
    area: AREA,
  })
    .input(updateIncidentInput)
    .output(incident),
  addUpdate: operation({
    method: "POST",
    path: "/incidents/{incidentId}/updates",
    operationId: "add_incident_update",
    summary: "Publish an incident update",
    description:
      "Publishes a status update that subscribers and status pages show, and sets the incident's status. Status resolved closes the incident. Use add_incident_note for internal remarks.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    successStatus: 201,
    scope: "mcp:execute",
    confirm: true,
    synonyms: ["resolve", "close incident", "status update"],
  })
    .input(incidentUpdateInput)
    .output(incident),
  addNote: operation({
    method: "POST",
    path: "/incidents/{incidentId}/notes",
    operationId: "add_incident_note",
    summary: "Add an internal note",
    description:
      "Adds an internal note to an incident, for example what was checked or changed. Notes are visible to the team only and notify nobody.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    successStatus: 201,
    synonyms: ["comment", "log what I did", "remark"],
  })
    .input(incidentNoteInput)
    .output(incident),
  acknowledge: operation({
    method: "POST",
    path: "/incidents/{incidentId}/acknowledge",
    operationId: "acknowledge_incident",
    summary: "Acknowledge an incident",
    description:
      "Marks an open incident as acknowledged by the signed-in user, so the team knows someone is on it.",
    tag: TAG,
    area: AREA,
    synonyms: ["ack", "take ownership"],
  })
    .input(z.object({ incidentId: id }))
    .output(incident),
};
