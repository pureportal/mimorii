import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "../../lib/cn";
import { Card } from "../ui/card";

export function TotalTile({
  label,
  value,
  change,
  lowerIsBetter = false,
}: {
  label: string;
  value: string;
  change: number | null;
  lowerIsBetter?: boolean;
}) {
  const visibleChange = change !== null && Math.abs(change) >= 0.5 ? change : null;
  return (
    <Card className="p-5">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-2 font-display text-2xl font-black">{value}</p>
      <div className="mt-1 min-h-lh text-xs font-semibold">
        {visibleChange === null ? null : (
          <p
            className={cn(
              "flex items-center gap-0.5",
              visibleChange < 0 === lowerIsBetter ? "text-success-strong" : "text-danger"
            )}
            aria-label={`${visibleChange > 0 ? "Up" : "Down"} ${Math.abs(visibleChange).toFixed(0)}% from previous period`}
          >
            {visibleChange < 0 ? (
              <ArrowDownRight className="size-3.5" />
            ) : (
              <ArrowUpRight className="size-3.5" />
            )}
            {Math.abs(visibleChange).toFixed(0)}%
          </p>
        )}
      </div>
    </Card>
  );
}
