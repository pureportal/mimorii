import type { IncidentStatus } from "@mimorii/contracts";
import { capitalize } from "./format";

const TONES: Record<IncidentStatus, "danger" | "warning" | "good"> = {
  investigating: "danger",
  identified: "warning",
  monitoring: "warning",
  resolved: "good",
};

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <span className="badge" data-tone={TONES[status]}>
      {capitalize(status)}
    </span>
  );
}
