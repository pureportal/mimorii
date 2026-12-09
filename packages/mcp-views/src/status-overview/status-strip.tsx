import { formatDateTime } from "../shared/format";
import type { StatusBucket } from "./types";

const SEGMENTS = [
  { key: "down", label: "Down" },
  { key: "degraded", label: "Degraded" },
  { key: "up", label: "Up" },
] as const;

interface StatusStripProps {
  buckets: StatusBucket[];
  locale: string | undefined;
}

export function StatusStrip({ buckets, locale }: StatusStripProps) {
  const total = buckets.reduce((sum, item) => sum + item.up + item.degraded + item.down, 0);
  const down = buckets.reduce((sum, item) => sum + item.down, 0);
  const degraded = buckets.reduce((sum, item) => sum + item.degraded, 0);
  return (
    <figure className="strip">
      <div
        className="strip-bars"
        role="img"
        aria-label={`${total} results: ${down} down, ${degraded} degraded`}
      >
        {buckets.map((item) => {
          const count = item.up + item.degraded + item.down;
          const details = SEGMENTS.map((segment) => `${segment.label} ${item[segment.key]}`);
          return (
            <div
              key={item.bucket}
              className="strip-bucket"
              title={`${formatDateTime(item.bucket, locale)}: ${details.join(", ")}`}
            >
              {SEGMENTS.map((segment) =>
                item[segment.key] > 0 ? (
                  <span
                    key={segment.key}
                    className="strip-segment"
                    data-status={segment.key}
                    style={{ flexGrow: item[segment.key] / count }}
                  />
                ) : null
              )}
            </div>
          );
        })}
      </div>
      <figcaption className="strip-legend">
        {SEGMENTS.map((segment) => (
          <span key={segment.key}>
            <span className="strip-swatch" data-status={segment.key} />
            {segment.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
