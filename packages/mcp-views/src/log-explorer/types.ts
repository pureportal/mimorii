import type { LogLevel } from "@mimorii/contracts";

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
  labels: Record<string, string>;
  attributes: Record<string, string | number | boolean | null>;
}

export interface LogPage {
  items: LogEntry[];
  nextCursor: string | null;
}

export interface LogSearch extends LogPage {
  teamId: string;
  query: string;
  from: string;
  to: string;
}
