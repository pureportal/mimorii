import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export function SwapLabel<Option extends string>({
  value,
  options,
}: {
  value: Option;
  options: Record<Option, ReactNode>;
}) {
  return (
    <span className="inline-grid justify-items-center">
      {(Object.keys(options) as Option[]).map((option) => (
        <span
          key={option}
          aria-hidden={option === value ? undefined : true}
          className={cn(
            "col-start-1 row-start-1 inline-flex items-center gap-2",
            option !== value && "invisible"
          )}
        >
          {options[option]}
        </span>
      ))}
    </span>
  );
}
