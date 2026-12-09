import type { LogLevel } from "@mimorii/contracts";
import { formatTime } from "../shared/format";
import type { LogEntry } from "./types";

const TONES: Partial<Record<LogLevel, "danger" | "warning">> = {
  fatal: "danger",
  error: "danger",
  warn: "warning",
};

interface LogRowProps {
  entry: LogEntry;
  locale: string | undefined;
}

export function LogRow({ entry, locale }: LogRowProps) {
  const fields = [...Object.entries(entry.labels), ...Object.entries(entry.attributes)];
  return (
    <li>
      <details className="log">
        <summary>
          <time dateTime={entry.timestamp} className="log-time">
            {formatTime(entry.timestamp, locale)}
          </time>
          <span className="badge log-level" data-tone={TONES[entry.level]}>
            {entry.level}
          </span>
          <span className="log-message">{entry.message}</span>
        </summary>
        <dl className="log-fields">
          {[["timestamp", entry.timestamp] as const, ...fields].map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{String(value)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}
