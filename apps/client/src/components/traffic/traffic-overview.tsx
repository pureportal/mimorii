import { useState } from "react";
import type { TrafficReport } from "../../api/client";
import { cn } from "../../lib/cn";
import { Button } from "../ui/button";
import { PageLoadOverview } from "./page-load-overview";
import { VisitorOverview } from "./visitor-overview";

const audiences = [
  { id: "everyone", label: "Everyone" },
  { id: "consented", label: "With consent" },
] as const;

type Audience = (typeof audiences)[number]["id"];

export function TrafficOverview({ report }: { report: TrafficReport }) {
  const [audience, setAudience] = useState<Audience>("everyone");
  const { pageLoads } = report;
  if (!pageLoads) return <VisitorOverview report={report} />;
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Audience" className="flex gap-1.5">
        {audiences.map(({ id, label }) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={audience === id ? "outline" : "ghost"}
            aria-pressed={audience === id}
            className={cn(audience === id && "border-lavender text-violet-strong")}
            onClick={() => setAudience(id)}
          >
            {label}
          </Button>
        ))}
      </div>
      {audience === "everyone" ? (
        <PageLoadOverview report={report} pageLoads={pageLoads} />
      ) : (
        <VisitorOverview report={report} />
      )}
    </div>
  );
}
