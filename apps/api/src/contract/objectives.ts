import { cursorQuery, entity, id, operation, page, title } from "@pureportal/api";
import * as z from "zod";
import { name, teamId } from "./shared.js";

const TAG = "Service objectives";
const AREA = "monitoring";

const windowDays = z.union([z.literal(7), z.literal(30), z.literal(90)]);
const targetPercent = z.number().min(90).max(99.999);
const latencyTargetMs = z.number().int().min(1).max(300_000);

export const objective = entity({
  teamId: id,
  resourceId: id.nullable(),
  resourceName: name.nullable(),
  checkId: id.nullable(),
  checkName: name.nullable(),
  targetPercent,
  windowDays,
  latencyTargetMs: latencyTargetMs.nullable(),
  availabilityPercent: z.number().min(0).max(100).nullable(),
  latencyP95Ms: z.number().min(0).nullable(),
  errorBudgetMinutes: z.number(),
  consumedBudgetMinutes: z.number(),
  remainingBudgetMinutes: z.number(),
  burnRate: z.number(),
  status: z.enum(["met", "at_risk", "breached", "no_data"]),
});

const objectiveFields = {
  title: title.max(120),
  resourceId: id.nullable().optional(),
  checkId: id.nullable().optional(),
  targetPercent,
  windowDays,
  latencyTargetMs: latencyTargetMs.nullable().optional(),
};

const createObjectiveInput = z.object({ teamId, ...objectiveFields });
const updateObjectiveInput = z.object({
  objectiveId: id,
  ...z.object(objectiveFields).partial().shape,
});

export type ObjectiveFields = z.infer<z.ZodObject<typeof objectiveFields>>;
export type ObjectiveChanges = Partial<ObjectiveFields>;

export const objectivesContract = {
  list: operation({
    method: "GET",
    path: "/objectives",
    operationId: "list_objectives",
    summary: "List service objectives",
    description:
      "Lists a team's service level objectives with availability, p95 latency, error budget and status (met, at_risk, breached or no_data).",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["SLO", "error budget", "availability target"],
  })
    .input(z.object({ teamId, ...cursorQuery }))
    .output(page(objective)),
  create: operation({
    method: "POST",
    path: "/objectives",
    operationId: "create_objective",
    summary: "Create a service objective",
    description:
      "Sets an availability target, and optionally a p95 latency target, for a resource or one of its checks over 7, 30 or 90 days. Find resource and check IDs with search_resources and search_checks.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(createObjectiveInput)
    .output(objective),
  update: operation({
    method: "PATCH",
    path: "/objectives/{objectiveId}",
    operationId: "update_objective",
    summary: "Update a service objective",
    description: "Changes the target, window, latency target or scope of an objective.",
    tag: TAG,
    area: AREA,
  })
    .input(updateObjectiveInput)
    .output(objective),
  remove: operation({
    method: "DELETE",
    path: "/objectives/{objectiveId}",
    operationId: "delete_objective",
    summary: "Delete a service objective",
    description: "Deletes an objective. Its monitors keep running.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    destructive: true,
  })
    .input(z.object({ objectiveId: id }))
    .output(z.void()),
};
