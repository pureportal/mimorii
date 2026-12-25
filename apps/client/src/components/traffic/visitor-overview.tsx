import type { TrafficReport, TrafficTotals } from "../../api/client";
import { formatMilliseconds, formatPercent } from "../../lib/format";
import { percentChange } from "../../lib/traffic";
import { AudienceBreakdowns } from "./audience-breakdowns";
import { BreakdownList } from "./breakdown-list";
import { TotalTile } from "./total-tile";
import { TrafficChart } from "./traffic-chart";

const formatCount = (value: number | null) => (value ?? 0).toLocaleString();

const totalMetrics: Array<{
  key: keyof TrafficTotals;
  label: string;
  format: (value: number | null) => string;
  lowerIsBetter?: boolean;
}> = [
  { key: "visitors", label: "Visitors", format: formatCount },
  { key: "returningVisitors", label: "Returning visitors", format: formatCount },
  { key: "sessions", label: "Visits", format: formatCount },
  { key: "pageviews", label: "Pageviews", format: formatCount },
  { key: "bounceRate", label: "Bounce rate", format: formatPercent, lowerIsBetter: true },
  { key: "averageEngagementMs", label: "Time on page", format: formatMilliseconds },
];

export function VisitorOverview({ report }: { report: TrafficReport }) {
  const metrics = totalMetrics.filter(
    ({ key }) => key !== "returningVisitors" || report.totals.returningVisitors !== null
  );
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {metrics.map((metric) => (
          <TotalTile
            key={metric.key}
            label={metric.label}
            value={metric.format(report.totals[metric.key])}
            change={percentChange(report.totals[metric.key], report.previousTotals[metric.key])}
            lowerIsBetter={metric.lowerIsBetter}
          />
        ))}
      </section>
      <TrafficChart
        peopleLabel="Visitors"
        granularity={report.granularity}
        points={report.series.map(({ bucket, visitors, pageviews }) => ({
          bucket,
          people: visitors,
          pageviews,
        }))}
      />
      <section className="grid gap-6 xl:grid-cols-2">
        <BreakdownList
          title="Pages"
          valueLabel="Pageviews"
          items={report.pages.map((page) => ({
            key: page.path,
            label: page.path,
            value: page.pageviews,
            detail:
              page.averageScrollDepth === null ? undefined : `${page.averageScrollDepth}% scrolled`,
          }))}
        />
        <BreakdownList
          title="Events"
          valueLabel="Count"
          items={report.events.map((event) => ({
            key: event.name,
            label: event.name,
            value: event.count,
            detail: `${event.visitors.toLocaleString()} visitors`,
            values: event.properties,
          }))}
        />
        <BreakdownList
          title="Sources"
          items={report.referrers.map((row) => ({
            key: row.value,
            label: row.value,
            value: row.visitors,
          }))}
        />
        <BreakdownList
          title="Entry pages"
          valueLabel="Visits"
          items={report.entryPages.map((row) => ({
            key: row.value,
            label: row.value,
            value: row.pageviews,
          }))}
        />
        {report.campaigns.length ? (
          <BreakdownList
            title="Campaigns"
            items={report.campaigns.map((row) => ({
              key: row.value,
              label: row.value,
              value: row.visitors,
            }))}
          />
        ) : null}
        <AudienceBreakdowns lists={report} valueLabel="Visitors" countOf={(row) => row.visitors} />
      </section>
    </div>
  );
}
