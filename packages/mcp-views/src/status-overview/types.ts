import type { IncidentStatus } from "@mimorii/contracts";

export interface StatusBucket {
  bucket: string;
  up: number;
  degraded: number;
  down: number;
}

export interface ActiveIncident {
  id: string;
  title: string;
  status: IncidentStatus;
  webUrl: string;
}

export interface StatusOverview {
  passing: number;
  warning: number;
  critical: number;
  down: number;
  uptime24h: number | null;
  uptime30d: number | null;
  averageLatencyMs: number | null;
  openIncidents: number;
  breachedObjectives: number;
  statusTimeline: StatusBucket[];
  incidents: ActiveIncident[];
}
