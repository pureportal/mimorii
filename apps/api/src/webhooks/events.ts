import { incidentImpacts } from "@mimorii/contracts";
import { defineEvents } from "@pureportal/webhooks";
import * as z from "zod";
import { SLUG } from "../contract/shared.js";

const teamId = z.string().describe("Team the event belongs to.");
const incident = z.object({
  teamId,
  source: z.enum(["manual", "check", "heartbeat", "log"]),
  impact: z.enum(incidentImpacts),
});
const monitor = z.object({
  teamId,
  monitorType: z.enum(["check", "heartbeat"]),
  resourceId: z.string().nullable(),
});
const maintenance = z.object({
  teamId,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
});

export const mimoriiEvents = defineEvents(SLUG, [
  {
    type: "mimorii.incident.opened",
    description:
      "An incident was opened by a person or because a check, heartbeat or log alert failed.",
    data: incident,
  },
  {
    type: "mimorii.incident.resolved",
    description: "An incident was resolved.",
    data: incident,
  },
  {
    type: "mimorii.monitor.down",
    description: "A check or heartbeat started failing.",
    data: monitor.extend({ message: z.string().max(500).nullable() }),
  },
  {
    type: "mimorii.monitor.up",
    description: "A failing check or heartbeat works again.",
    data: monitor,
  },
  {
    type: "mimorii.maintenance.started",
    description: "A maintenance window started.",
    data: maintenance,
  },
  {
    type: "mimorii.maintenance.ended",
    description: "A maintenance window ended.",
    data: maintenance,
  },
  {
    type: "mimorii.log_alert.triggered",
    description: "A log alert's condition held long enough and the alert started firing.",
    data: z.object({ teamId, matchCount: z.number().int().min(0) }),
  },
]);

export type MimoriiEventType =
  | "mimorii.incident.opened"
  | "mimorii.incident.resolved"
  | "mimorii.monitor.down"
  | "mimorii.monitor.up"
  | "mimorii.maintenance.started"
  | "mimorii.maintenance.ended"
  | "mimorii.log_alert.triggered";
