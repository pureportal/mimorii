import type { HTMLAttributes, LabelHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export function Field({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("grid grid-cols-1 gap-1.5", className)} {...props} />;
}

export function FieldLabel({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm font-medium text-ink", className)} {...props} />;
}

export function FieldError({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      aria-live="polite"
      className={cn("min-h-lh min-w-0 break-words text-xs font-medium text-danger", className)}
      {...props}
    />
  );
}
