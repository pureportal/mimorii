import { Injectable } from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";
import type { TrafficReport } from "../contract/traffic.js";
import { DatabaseService } from "../database/database.service.js";
import { parsePageLoad, type CountDimension, type PageLoad } from "./traffic-page-load.js";
import { hostMatches } from "./traffic-request.js";
import {
  granularityOf,
  previousWindow,
  type TrafficGranularity,
  type TrafficWindow,
} from "./traffic-window.js";

type PageLoadReport = NonNullable<TrafficReport["pageLoads"]>;
type PageLoadRow = PageLoadReport["pages"][number];

const reportedDimensions = {
  pages: "path",
  referrers: "referrer",
  campaigns: "campaign",
  countries: "country",
  devices: "device",
  browsers: "browser",
  operatingSystems: "os",
  languages: "language",
} as const satisfies Record<string, CountDimension>;

type ReportedDimension = keyof typeof reportedDimensions;

@Injectable()
export class TrafficCountsService {
  constructor(private readonly database: DatabaseService) {}

  async count(siteKey: string, headers: IncomingHttpHeaders): Promise<void> {
    const load = parsePageLoad(headers);
    if (!load) return;
    const site = await this.database.get<{ id: string; domains: string[] }>(
      "SELECT id, domains FROM traffic_sites WHERE public_key = ?",
      siteKey
    );
    if (!site || !hostMatches(load.host, site.domains)) return;
    await this.store(site.id, load);
    await this.database.run(
      `UPDATE traffic_sites SET last_event_at = now()
       WHERE id = ? AND (last_event_at IS NULL OR last_event_at < now() - interval '1 minute')`,
      site.id
    );
  }

  async report(siteId: string, window: TrafficWindow): Promise<TrafficReport["pageLoads"]> {
    const totals = await this.totals(siteId, window);
    if (!totals.pageviews) return null;
    const dimensions = Object.keys(reportedDimensions) as ReportedDimension[];
    const [previousTotals, series, entryPages, ...breakdowns] = await Promise.all([
      this.totals(siteId, previousWindow(window)),
      this.series(siteId, window, granularityOf(window)),
      this.breakdown(siteId, window, "path", "visits"),
      ...dimensions.map((key) =>
        this.breakdown(siteId, window, reportedDimensions[key], "pageviews")
      ),
    ]);
    return {
      totals,
      previousTotals,
      series,
      entryPages,
      ...(Object.fromEntries(dimensions.map((key, index) => [key, breakdowns[index]!])) as Record<
        ReportedDimension,
        PageLoadRow[]
      >),
    };
  }

  private async store(siteId: string, { startsVisit, values }: PageLoad): Promise<void> {
    const rows = Object.entries({ total: "", ...values })
      .filter(([, value]) => value !== undefined)
      .toSorted(([first], [second]) => first.localeCompare(second));
    await this.database.run(
      `INSERT INTO traffic_counts (site_id, bucket, dimension, value, pageviews, visits)
       VALUES ${rows.map(() => "(?, date_trunc('hour', now()), ?, ?, 1, ?)").join(", ")}
       ON CONFLICT (site_id, dimension, bucket, value) DO UPDATE
       SET pageviews = traffic_counts.pageviews + 1,
         visits = traffic_counts.visits + EXCLUDED.visits`,
      ...rows.flatMap(([dimension, value]) => [siteId, dimension, value, startsVisit ? 1 : 0])
    );
  }

  private async totals(siteId: string, window: TrafficWindow): Promise<PageLoadReport["totals"]> {
    const totals = await this.database.get<PageLoadReport["totals"]>(
      `SELECT COALESCE(SUM(pageviews), 0)::int AS pageviews, COALESCE(SUM(visits), 0)::int AS visits
       FROM traffic_counts
       WHERE site_id = ? AND dimension = 'total' AND bucket >= ? AND bucket < ?`,
      siteId,
      window.from,
      window.to
    );
    return totals!;
  }

  private series(
    siteId: string,
    window: TrafficWindow,
    granularity: TrafficGranularity
  ): Promise<PageLoadReport["series"]> {
    return this.database.all<PageLoadReport["series"][number]>(
      `SELECT to_char(b.bucket AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS bucket,
         COALESCE(c.visits, 0)::int AS visits, COALESCE(c.pageviews, 0)::int AS pageviews
       FROM generate_series(date_trunc(?, ?::timestamptz), ?::timestamptz - interval '1 microsecond',
         (?::text)::interval) AS b(bucket)
       LEFT JOIN (
         SELECT date_trunc(?, bucket) AS bucket, SUM(visits) AS visits, SUM(pageviews) AS pageviews
         FROM traffic_counts
         WHERE site_id = ? AND dimension = 'total' AND bucket >= ? AND bucket < ?
         GROUP BY 1
       ) c ON c.bucket = b.bucket
       ORDER BY b.bucket`,
      granularity,
      window.from,
      window.to,
      `1 ${granularity}`,
      granularity,
      siteId,
      window.from,
      window.to
    );
  }

  private breakdown(
    siteId: string,
    window: TrafficWindow,
    dimension: CountDimension,
    order: "pageviews" | "visits"
  ): Promise<PageLoadRow[]> {
    return this.database.all<PageLoadRow>(
      `SELECT value, SUM(visits)::int AS visits, SUM(pageviews)::int AS pageviews
       FROM traffic_counts
       WHERE site_id = ? AND dimension = ? AND bucket >= ? AND bucket < ?
       GROUP BY value HAVING SUM(${order}) > 0
       ORDER BY SUM(${order}) DESC, value LIMIT 20`,
      siteId,
      dimension,
      window.from,
      window.to
    );
  }
}
