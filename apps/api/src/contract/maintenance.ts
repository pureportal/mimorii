import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import { maintenanceRecurrences } from "@mimorii/contracts";
import * as z from "zod";
import { reference, teamId } from "./shared.js";

const TAG = "Maintenance";
const AREA = "incidents";
const FIND = "Find maintenance windows with list_maintenance_windows.";

const recurrence = z.enum(maintenanceRecurrences);

export const maintenanceWindow = entity({
  teamId: id,
  startsAt: timestamp,
  endsAt: timestamp,
  recurrence,
  recurrenceUntil: timestamp.nullable(),
  status: z.enum(["scheduled", "active", "completed", "cancelled"]),
  nextStartsAt: timestamp.nullable(),
  nextEndsAt: timestamp.nullable(),
  suppressNotifications: z.boolean(),
  resources: z.array(reference).max(200),
});

const windowFields = {
  title: title.max(120),
  startsAt: timestamp,
  endsAt: timestamp,
  recurrence: recurrence.optional(),
  recurrenceUntil: timestamp.nullable().optional(),
  suppressNotifications: z.boolean().optional(),
  resourceIds: z.array(id).min(1).max(200),
};

const createMaintenanceWindowInput = z.object({ teamId, ...windowFields });
const updateMaintenanceWindowInput = z.object({
  maintenanceWindowId: id,
  ...z.object(windowFields).partial().shape,
});

export type MaintenanceWindowFields = z.infer<z.ZodObject<typeof windowFields>>;
export type MaintenanceWindowChanges = Partial<MaintenanceWindowFields>;

export const maintenanceContract = {
  list: operation({
    method: "GET",
    path: "/maintenance-windows",
    operationId: "list_maintenance_windows",
    summary: "List maintenance windows",
    description:
      "Lists a team's maintenance windows, latest start first, with their status and next occurrence.",
    tag: TAG,
    area: AREA,
    synonyms: ["planned downtime", "scheduled maintenance"],
  })
    .input(z.object({ teamId, ...cursorQuery }))
    .output(page(maintenanceWindow)),
  get: operation({
    method: "GET",
    path: "/maintenance-windows/{maintenanceWindowId}",
    operationId: "get_maintenance_window",
    summary: "Get a maintenance window",
    description: `Reads one maintenance window with its resources and next occurrence. ${FIND}`,
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ maintenanceWindowId: id }))
    .output(maintenanceWindow),
  create: operation({
    method: "POST",
    path: "/maintenance-windows",
    operationId: "create_maintenance_window",
    summary: "Schedule maintenance",
    description:
      "Schedules a maintenance window for resources, once or repeating. While it runs, incidents for those resources notify nobody unless suppressNotifications is false. Find resource IDs with search_resources.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    synonyms: ["plan downtime", "mute alerts"],
  })
    .input(createMaintenanceWindowInput)
    .output(maintenanceWindow),
  update: operation({
    method: "PATCH",
    path: "/maintenance-windows/{maintenanceWindowId}",
    operationId: "update_maintenance_window",
    summary: "Update a maintenance window",
    description: "Changes the times, repetition, resources or notification setting of a window.",
    tag: TAG,
    area: AREA,
  })
    .input(updateMaintenanceWindowInput)
    .output(maintenanceWindow),
  cancel: operation({
    method: "POST",
    path: "/maintenance-windows/{maintenanceWindowId}/cancel",
    operationId: "cancel_maintenance_window",
    summary: "Cancel a maintenance window",
    description: "Cancels a scheduled or running window and all its future occurrences.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ maintenanceWindowId: id }))
    .output(maintenanceWindow),
  remove: operation({
    method: "DELETE",
    path: "/maintenance-windows/{maintenanceWindowId}",
    operationId: "delete_maintenance_window",
    summary: "Delete a maintenance window",
    description: "Deletes a maintenance window and its history for good. The user confirms first.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ maintenanceWindowId: id }))
    .output(z.void()),
};
