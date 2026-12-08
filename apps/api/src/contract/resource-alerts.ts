import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import { resourceAlertMetrics, resourceAlertOperators } from "@mimorii/contracts";
import * as z from "zod";
import { snakeEnum } from "./shared.js";

const TAG = "Resource alerts";
const AREA = "monitoring";
const FIND = "Find alert conditions with list_resource_alerts.";

const threshold = z.union([z.number(), z.boolean()]);

export const resourceAlert = entity({
  resourceId: id,
  metric: snakeEnum(resourceAlertMetrics),
  operator: snakeEnum(resourceAlertOperators),
  threshold,
  recoveryThreshold: threshold.nullable(),
  requiredSamples: z.number().int().min(1),
  enabled: z.boolean(),
  active: z.boolean(),
  lastEvaluatedAt: timestamp.nullable(),
  triggeredAt: timestamp.nullable(),
});

const alertSettings = {
  title: title.max(100),
  metric: snakeEnum(resourceAlertMetrics),
  operator: snakeEnum(resourceAlertOperators).describe(
    "Comparison of the metric with the threshold; true/false metrics use equals."
  ),
  threshold: threshold.describe("Number for numeric metrics, true or false for the others."),
  recoveryThreshold: threshold
    .nullable()
    .optional()
    .describe("Value the metric must return past before the alert recovers."),
  requiredSamples: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe("Consecutive matching samples before the alert fires."),
  enabled: z.boolean().optional(),
};

const createAlertInput = z.object({
  resourceId: id.describe("Mobile device resource. Find resources with search_resources."),
  ...alertSettings,
});
const updateAlertInput = z.object({
  alertId: id,
  ...z.object(alertSettings).partial().shape,
});

export type ResourceAlertSettings = Omit<z.infer<typeof createAlertInput>, "resourceId">;
export type ResourceAlertChanges = Omit<z.infer<typeof updateAlertInput>, "alertId">;

export const resourceAlertsContract = {
  list: operation({
    method: "GET",
    path: "/resources/{resourceId}/alerts",
    operationId: "list_resource_alerts",
    summary: "List resource alerts",
    description:
      "Lists the alert conditions on a mobile device's battery, memory, storage and network readings. Find resources with search_resources.",
    tag: TAG,
    area: AREA,
    synonyms: ["device alerts", "battery alert", "thresholds"],
  })
    .input(z.object({ resourceId: id, ...cursorQuery }))
    .output(page(resourceAlert)),
  create: operation({
    method: "POST",
    path: "/resource-alerts",
    operationId: "create_resource_alert",
    summary: "Create a resource alert",
    description:
      "Adds an alert condition to a mobile device, such as battery below 20 percent or no internet.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(createAlertInput)
    .output(resourceAlert),
  update: operation({
    method: "PATCH",
    path: "/resource-alerts/{alertId}",
    operationId: "update_resource_alert",
    summary: "Update a resource alert",
    description: `Changes an alert condition's metric, threshold or sample count, or pauses it with enabled false. ${FIND}`,
    tag: TAG,
    area: AREA,
  })
    .input(updateAlertInput)
    .output(resourceAlert),
  remove: operation({
    method: "DELETE",
    path: "/resource-alerts/{alertId}",
    operationId: "delete_resource_alert",
    summary: "Delete a resource alert",
    description: `Deletes an alert condition. ${FIND}`,
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ alertId: id }))
    .output(z.void()),
};
