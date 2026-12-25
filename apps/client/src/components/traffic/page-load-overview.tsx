import type { TrafficReport } from "../../api/client";
import { formatPercent } from "../../lib/format";
import { percentChange } from "../../lib/traffic";
import { AudienceBreakdowns } from "./audience-breakdowns";
import { BreakdownList } from "./breakdown-list";
import { TotalTile } from "./total-tile";
import { TrafficChart } from "./traffic-chart";

type PageLoads = NonNullable<TrafficReport["pageLoads"]>;
type PageLoadRow = PageLoads["pages"][number];

export function PageLoadOverview({
  report,
  pageLoads,
}: {
  report: TrafficReport;
  pageLoads: PageLoads;
}) {
  const { totals, previousTotals } = pageLoads;
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <TotalTile
          label="Visits"
          value={totals.visits.toLocaleString()}
          change={percentChange(totals.visits, previousTotals.visits)}
        />
        <TotalTile
          label="Pageviews"
          value={totals.pageviews.toLocaleString()}
          change={percentChange(totals.pageviews, previousTotals.pageviews)}
        />
        <TotalTile
          label="Visits with consent"
          value={formatPercent(consentRate(report.totals.sessions, totals.visits))}
          change={percentChange(
            consentRate(report.totals.sessions, totals.visits),
            consentRate(report.previousTotals.sessions, previousTotals.visits)
          )}
        />
      </section>
      <TrafficChart
        peopleLabel="Visits"
        granularity={report.granularity}
        points={pageLoads.series.map(({ bucket, visits, pageviews }) => ({
          bucket,
          people: visits,
          pageviews,
        }))}
      />
      <section className="grid gap-6 xl:grid-cols-2">
        <BreakdownList
          title="Pages"
          valueLabel="Pageviews"
          items={pageLoads.pages.map((row) => rowItem(row, row.pageviews))}
        />
        <VisitList title="Sources" rows={pageLoads.referrers} />
        <VisitList title="Entry pages" rows={pageLoads.entryPages} />
        {pageLoads.campaigns.length ? (
          <VisitList title="Campaigns" rows={pageLoads.campaigns} />
        ) : null}
        <AudienceBreakdowns
          lists={pageLoads}
          valueLabel="Pageviews"
          countOf={(row) => row.pageviews}
        />
      </section>
    </div>
  );
}

function VisitList({ title, rows }: { title: string; rows: PageLoadRow[] }) {
  return (
    <BreakdownList
      title={title}
      valueLabel="Visits"
      items={rows.map((row) => rowItem(row, row.visits))}
    />
  );
}

function rowItem(row: PageLoadRow, value: number) {
  return { key: row.value, label: row.value, value };
}

function consentRate(measured: number, visits: number): number | null {
  return visits ? Math.min(100, (measured / visits) * 100) : null;
}
