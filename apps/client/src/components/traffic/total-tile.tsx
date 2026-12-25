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
  const improving = change !== null && (lowerIsBetter ? change < 0 : change > 0);
  const Icon = change !== null && change < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <Card className="p-5">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-2 font-display text-2xl font-black">{value}</p>
      {change !== null && Math.abs(change) >= 0.5 ? (
        <p
          className={cn(
            "mt-1 flex items-center gap-0.5 text-xs font-semibold",
            improving ? "text-success-strong" : "text-danger"
          )}
          aria-label={`${change > 0 ? "Up" : "Down"} ${Math.abs(change).toFixed(0)}% from previous period`}
        >
          <Icon className="size-3.5" />
          {Math.abs(change).toFixed(0)}%
        </p>
      ) : null}
    </Card>
  );
}
