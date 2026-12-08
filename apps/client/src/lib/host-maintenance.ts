import { hostMaintenanceChecks } from "@mimorii/contracts";
import type { Check } from "../api/client";

const findingMetrics: Partial<Record<(typeof hostMaintenanceChecks)[number]["key"], string>> = {
  securityUpdates: "pendingSecurityUpdateCount",
  softwareUpdates: "pendingUpdateCount",
  updateData: "updateDataAgeHours",
  failedServices: "failedServiceCount",
};

const findingStatuses = ["okay", "warning", "critical", "unavailable"] as const;
export type HostMaintenanceStatus = (typeof findingStatuses)[number];

function isFindingStatus(value: unknown): value is HostMaintenanceStatus {
  return findingStatuses.some((status) => status === value);
}

export function hostMaintenanceFindings(metrics: Check["latestMetrics"]) {
  return hostMaintenanceChecks.flatMap(({ key, label }) => {
    const metric = `maintenance.${key}.status`;
    const status = metrics[metric];
    if (!isFindingStatus(status)) return [];
    const detail = metrics[`maintenance.${key}.detail`];
    return [
      {
        key: metric,
        label,
        status,
        metric: findingMetrics[key],
        detail: typeof detail === "string" ? detail : "",
      },
    ];
  });
}
