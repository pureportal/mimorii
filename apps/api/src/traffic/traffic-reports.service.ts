import { BadRequestException, Injectable } from "@nestjs/common";
import {
  rateWebVital,
  trafficDevices,
  type TrafficDevice,
  type TrafficHeatmapOverlay,
  type WebVitalName,
} from "@mimorii/contracts";
import type { TrafficHeatmap, TrafficLive, TrafficReport } from "../contract/traffic.js";
import { normalizePath } from "@pureportal/analytics/privacy";
import { DatabaseService } from "../database/database.service.js";
import { TrafficCountsService } from "./traffic-counts.service.js";
import {
  DAY_MS,
  granularityOf,
  parseWindow,
  previousWindow,
  type TrafficGranularity,
  type TrafficWindow,
} from "./traffic-window.js";

const breakdownColumns = {
  referrers: "COALESCE(utm_source, referrer_host, 'Direct')",
  campaigns: `CASE WHEN COALESCE(utm_medium, utm_campaign) IS NOT NULL
    THEN concat_ws(' / ', utm_source, utm_medium, utm_campaign) END`,
  countries: "COALESCE(country, 'Unknown')",
  devices: "device",
  browsers: "browser",
  operatingSystems: "os",
  languages: "COALESCE(language, 'Unknown')",
} as const;

type BreakdownKey = keyof typeof breakdownColumns;
type BreakdownRow = TrafficReport["referrers"][number];

const sessionsCte = `
  WITH pv AS (
    SELECT visitor_hash, consented, path, occurred_at,
      CASE WHEN occurred_at - LAG(occurred_at) OVER (PARTITION BY visitor_hash ORDER BY occurred_at)
        <= interval '30 minutes' THEN 0 ELSE 1 END AS starts
    FROM traffic_events
    WHERE site_id = ? AND kind = 'pageview' AND occurred_at >= ? AND occurred_at < ?
  ), numbered AS (
    SELECT visitor_hash, SUM(starts) OVER (
      PARTITION BY visitor_hash ORDER BY occurred_at ROWS UNBOUNDED PRECEDING) AS session
    FROM pv
  ), sessions AS (
    SELECT COUNT(*) AS views FROM numbered GROUP BY visitor_hash, session
  )`;

@Injectable()
export class TrafficReportsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly counts: TrafficCountsService
  ) {}

  async report(siteId: string, range: { from?: string; to?: string }): Promise<TrafficReport> {
    const window = parseWindow(range);
    const granularity = granularityOf(window);
    const breakdownKeys = Object.keys(breakdownColumns) as BreakdownKey[];
    const [
      pageLoads,
      totals,
      previousTotals,
      series,
      pages,
      entryPages,
      events,
      vitals,
      errors,
      ...breakdowns
    ] = await Promise.all([
      this.counts.report(siteId, window),
      this.totals(siteId, window),
      this.totals(siteId, previousWindow(window)),
      this.series(siteId, window, granularity),
      this.pages(siteId, window),
      this.entryPages(siteId, window),
      this.events(siteId, window),
      this.vitals(siteId, window),
      this.errors(siteId, window),
      ...breakdownKeys.map((key) => this.breakdown(siteId, window, key)),
    ]);
    const breakdownByKey = Object.fromEntries(
      breakdownKeys.map((key, index) => [key, breakdowns[index]!])
    ) as Record<BreakdownKey, BreakdownRow[]>;
    return {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      granularity,
      pageLoads,
      totals,
      previousTotals,
      series,
      pages,
      entryPages,
      events,
      vitals,
      errors,
      ...breakdownByKey,
    };
  }

  async live(siteId: string): Promise<TrafficLive> {
    const since = new Date(Date.now() - 5 * 60_000);
    const [count, pages] = await Promise.all([
      this.database.get<{ visitors: number }>(
        `SELECT COUNT(DISTINCT visitor_hash)::int AS visitors FROM traffic_events
         WHERE site_id = ? AND occurred_at >= ?`,
        siteId,
        since
      ),
      this.database.all<{ path: string; visitors: number }>(
        `SELECT path, COUNT(DISTINCT visitor_hash)::int AS visitors FROM traffic_events
         WHERE site_id = ? AND occurred_at >= ?
         GROUP BY path ORDER BY visitors DESC, path LIMIT 10`,
        siteId,
        since
      ),
    ]);
    return { visitors: count?.visitors ?? 0, pages };
  }

  async heatmap(
    siteId: string,
    input: { path: string; device: TrafficDevice; from?: string; to?: string }
  ): Promise<TrafficHeatmap> {
    const window = parseWindow(input);
    const path = normalizePath(new URL(input.path, "https://page.invalid").pathname);
    const device = input.device;
    const scope = [siteId, path, device, window.from, window.to];
    const [elements, totals, scroll] = await Promise.all([
      this.database.all<{
        selector: string;
        label: string | null;
        clicks: number;
        rage_clicks: number;
      }>(
        `SELECT selector, MODE() WITHIN GROUP (ORDER BY label) AS label, COUNT(*)::int AS clicks,
           COUNT(*) FILTER (WHERE rage)::int AS rage_clicks
         FROM traffic_clicks
         WHERE site_id = ? AND path = ? AND device = ? AND occurred_at >= ? AND occurred_at < ?
         GROUP BY selector ORDER BY clicks DESC, selector LIMIT 50`,
        ...scope
      ),
      this.database.get<{ pageviews: number; clicks: number; rage_clicks: number }>(
        `SELECT
           (SELECT COUNT(*)::int FROM traffic_events
            WHERE site_id = ? AND path = ? AND device = ? AND occurred_at >= ? AND occurred_at < ?
              AND kind = 'pageview') AS pageviews,
           COUNT(*)::int AS clicks, COUNT(*) FILTER (WHERE rage)::int AS rage_clicks
         FROM traffic_clicks
         WHERE site_id = ? AND path = ? AND device = ? AND occurred_at >= ? AND occurred_at < ?`,
        ...scope,
        ...scope
      ),
      this.database.get<{ d25: number; d50: number; d75: number; d100: number }>(
        `SELECT COUNT(*) FILTER (WHERE scroll_depth >= 25)::int AS d25,
           COUNT(*) FILTER (WHERE scroll_depth >= 50)::int AS d50,
           COUNT(*) FILTER (WHERE scroll_depth >= 75)::int AS d75,
           COUNT(*) FILTER (WHERE scroll_depth >= 98)::int AS d100
         FROM traffic_events
         WHERE site_id = ? AND path = ? AND device = ? AND occurred_at >= ? AND occurred_at < ?
           AND kind = 'leave'`,
        ...scope
      ),
    ]);
    return {
      path,
      device,
      pageviews: totals?.pageviews ?? 0,
      clicks: totals?.clicks ?? 0,
      rageClicks: totals?.rage_clicks ?? 0,
      elements: elements.map((row) => ({
        selector: row.selector,
        label: row.label,
        clicks: row.clicks,
        rageClicks: row.rage_clicks,
      })),
      scroll: [
        { depth: 25, pageviews: scroll?.d25 ?? 0 },
        { depth: 50, pageviews: scroll?.d50 ?? 0 },
        { depth: 75, pageviews: scroll?.d75 ?? 0 },
        { depth: 100, pageviews: scroll?.d100 ?? 0 },
      ],
    };
  }

  async overlay(
    siteId: string,
    input: { path?: string; device?: string }
  ): Promise<TrafficHeatmapOverlay> {
    const path = requirePath(input.path);
    const device = parseDevice(input.device);
    const points = await this.database.all<{
      selector: string;
      x: number;
      y: number;
      clicks: number;
      rage_clicks: number;
    }>(
      `SELECT selector, (x / 25) * 25 + 12 AS x, (y / 25) * 25 + 12 AS y, COUNT(*)::int AS clicks,
         COUNT(*) FILTER (WHERE rage)::int AS rage_clicks
       FROM traffic_clicks
       WHERE site_id = ? AND path = ? AND device = ? AND occurred_at >= ?
       GROUP BY 1, 2, 3 ORDER BY clicks DESC LIMIT 2000`,
      siteId,
      path,
      device,
      new Date(Date.now() - 30 * DAY_MS)
    );
    return {
      path,
      device,
      points: points.map((point) => ({
        selector: point.selector,
        x: point.x,
        y: point.y,
        clicks: point.clicks,
        rageClicks: point.rage_clicks,
      })),
    };
  }

  private async totals(siteId: string, window: TrafficWindow): Promise<TrafficReport["totals"]> {
    const row = await this.database.get<{
      pageviews: number;
      visitors: number;
      sessions: number;
      bounces: number;
      consented: number;
      returning: number;
      engagement: number | null;
    }>(
      `${sessionsCte}
       SELECT (SELECT COUNT(*) FROM pv)::int AS pageviews,
         (SELECT COUNT(DISTINCT visitor_hash) FROM pv)::int AS visitors,
         (SELECT COUNT(*) FROM sessions)::int AS sessions,
         (SELECT COUNT(*) FILTER (WHERE views = 1) FROM sessions)::int AS bounces,
         (SELECT COUNT(DISTINCT visitor_hash) FROM pv WHERE consented)::int AS consented,
         (SELECT COUNT(*) FROM (
            SELECT visitor_hash FROM pv WHERE consented GROUP BY visitor_hash
            HAVING SUM(starts) > 1 OR EXISTS (
              SELECT 1 FROM traffic_events earlier
              WHERE earlier.site_id = ? AND earlier.visitor_hash = pv.visitor_hash
                AND earlier.occurred_at < ?)
          ) AS returned)::int AS returning,
         (SELECT AVG(value) FROM traffic_events
          WHERE site_id = ? AND kind = 'leave' AND occurred_at >= ? AND occurred_at < ?) AS engagement`,
      siteId,
      window.from,
      window.to,
      siteId,
      window.from,
      siteId,
      window.from,
      window.to
    );
    const sessions = row?.sessions ?? 0;
    return {
      visitors: row?.visitors ?? 0,
      returningVisitors: row?.consented ? row.returning : null,
      pageviews: row?.pageviews ?? 0,
      sessions,
      bounceRate: sessions ? (row!.bounces / sessions) * 100 : null,
      averageEngagementMs:
        row?.engagement === null || row?.engagement === undefined
          ? null
          : Math.round(row.engagement),
    };
  }

  private series(
    siteId: string,
    window: TrafficWindow,
    granularity: TrafficGranularity
  ): Promise<TrafficReport["series"]> {
    return this.database.all<TrafficReport["series"][number]>(
      `SELECT to_char(b.bucket AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS bucket,
         COALESCE(s.visitors, 0)::int AS visitors, COALESCE(s.pageviews, 0)::int AS pageviews
       FROM generate_series(date_trunc(?, ?::timestamptz), ?::timestamptz - interval '1 microsecond',
         (?::text)::interval) AS b(bucket)
       LEFT JOIN (
         SELECT date_trunc(?, occurred_at) AS bucket, COUNT(DISTINCT visitor_hash) AS visitors,
           COUNT(*) AS pageviews
         FROM traffic_events
         WHERE site_id = ? AND kind = 'pageview' AND occurred_at >= ? AND occurred_at < ?
         GROUP BY 1
       ) s ON s.bucket = b.bucket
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

  private async pages(siteId: string, window: TrafficWindow): Promise<TrafficReport["pages"]> {
    const rows = await this.database.all<{
      path: string;
      visitors: number;
      pageviews: number;
      engagement: number | null;
      scroll: number | null;
    }>(
      `SELECT p.path, p.visitors, p.pageviews, l.engagement, l.scroll
       FROM (
         SELECT path, COUNT(DISTINCT visitor_hash)::int AS visitors, COUNT(*)::int AS pageviews
         FROM traffic_events
         WHERE site_id = ? AND kind = 'pageview' AND occurred_at >= ? AND occurred_at < ?
         GROUP BY path ORDER BY pageviews DESC, path LIMIT 20
       ) p
       LEFT JOIN (
         SELECT path, AVG(value) AS engagement, AVG(scroll_depth) AS scroll
         FROM traffic_events
         WHERE site_id = ? AND kind = 'leave' AND occurred_at >= ? AND occurred_at < ?
         GROUP BY path
       ) l ON l.path = p.path
       ORDER BY p.pageviews DESC, p.path`,
      siteId,
      window.from,
      window.to,
      siteId,
      window.from,
      window.to
    );
    return rows.map((row) => ({
      path: row.path,
      visitors: row.visitors,
      pageviews: row.pageviews,
      averageEngagementMs: row.engagement === null ? null : Math.round(row.engagement),
      averageScrollDepth: row.scroll === null ? null : Math.round(row.scroll),
    }));
  }

  private entryPages(siteId: string, window: TrafficWindow): Promise<BreakdownRow[]> {
    return this.database.all<BreakdownRow>(
      `${sessionsCte}
       SELECT path AS value, COUNT(DISTINCT visitor_hash)::int AS visitors, COUNT(*)::int AS pageviews
       FROM pv WHERE starts = 1 GROUP BY path ORDER BY pageviews DESC, path LIMIT 10`,
      siteId,
      window.from,
      window.to
    );
  }

  private breakdown(
    siteId: string,
    window: TrafficWindow,
    key: BreakdownKey
  ): Promise<BreakdownRow[]> {
    const column = breakdownColumns[key];
    return this.database.all<BreakdownRow>(
      `SELECT ${column} AS value, COUNT(DISTINCT visitor_hash)::int AS visitors, COUNT(*)::int AS pageviews
       FROM traffic_events
       WHERE site_id = ? AND kind = 'pageview' AND occurred_at >= ? AND occurred_at < ?
         AND ${column} IS NOT NULL
       GROUP BY 1 ORDER BY visitors DESC, pageviews DESC, 1 LIMIT 10`,
      siteId,
      window.from,
      window.to
    );
  }

  private async events(siteId: string, window: TrafficWindow): Promise<TrafficReport["events"]> {
    const [events, properties] = await Promise.all([
      this.database.all<{ name: string; count: number; visitors: number }>(
        `SELECT name, COUNT(*)::int AS count, COUNT(DISTINCT visitor_hash)::int AS visitors
         FROM traffic_events
         WHERE site_id = ? AND kind = 'event' AND occurred_at >= ? AND occurred_at < ?
         GROUP BY name ORDER BY count DESC, name LIMIT 20`,
        siteId,
        window.from,
        window.to
      ),
      this.database.all<{ event: string; name: string; value: string; count: number }>(
        `SELECT event, name, value, count FROM (
           SELECT e.name AS event, p.key AS name, p.value, COUNT(*)::int AS count,
             ROW_NUMBER() OVER (PARTITION BY e.name, p.key ORDER BY COUNT(*) DESC, p.value) AS place
           FROM traffic_events e CROSS JOIN LATERAL jsonb_each_text(e.properties) p
           WHERE e.site_id = ? AND e.kind = 'event' AND e.occurred_at >= ? AND e.occurred_at < ?
           GROUP BY e.name, p.key, p.value
         ) ranked
         WHERE place <= 5 ORDER BY event, name, place`,
        siteId,
        window.from,
        window.to
      ),
    ]);
    return events.map((event) => ({
      ...event,
      properties: properties
        .filter((property) => property.event === event.name)
        .map(({ name, value, count }) => ({ name, value, count })),
    }));
  }

  private async vitals(siteId: string, window: TrafficWindow): Promise<TrafficReport["vitals"]> {
    const rows = await this.database.all<{ name: WebVitalName; p75: number; samples: number }>(
      `SELECT name, percentile_cont(0.75) WITHIN GROUP (ORDER BY value) AS p75, COUNT(*)::int AS samples
       FROM traffic_events
       WHERE site_id = ? AND kind = 'vital' AND occurred_at >= ? AND occurred_at < ?
       GROUP BY name`,
      siteId,
      window.from,
      window.to
    );
    return rows.map((row) => ({
      name: row.name.toLowerCase() as Lowercase<WebVitalName>,
      p75: row.name === "CLS" ? Math.round(row.p75 * 1000) / 1000 : Math.round(row.p75),
      samples: row.samples,
      rating: rateWebVital(row.name, row.p75),
    }));
  }

  private async errors(siteId: string, window: TrafficWindow): Promise<TrafficReport["errors"]> {
    const rows = await this.database.all<{
      message: string;
      count: number;
      visitors: number;
      source: string | null;
      path: string | null;
      last_seen_at: string;
    }>(
      `SELECT name AS message, COUNT(*)::int AS count, COUNT(DISTINCT visitor_hash)::int AS visitors,
         MODE() WITHIN GROUP (ORDER BY source) AS source, MODE() WITHIN GROUP (ORDER BY path) AS path,
         MAX(occurred_at) AS last_seen_at
       FROM traffic_events
       WHERE site_id = ? AND kind = 'error' AND occurred_at >= ? AND occurred_at < ?
       GROUP BY name ORDER BY count DESC, name LIMIT 20`,
      siteId,
      window.from,
      window.to
    );
    return rows.map((row) => ({
      message: row.message,
      count: row.count,
      visitors: row.visitors,
      source: row.source,
      path: row.path,
      lastSeenAt: new Date(row.last_seen_at).toISOString(),
    }));
  }
}

function requirePath(value: string | undefined): string {
  if (!value?.startsWith("/") || value.length > 300) throw new BadRequestException("Choose a page");
  return normalizePath(new URL(value, "https://page.invalid").pathname);
}

function parseDevice(value: string | undefined): TrafficDevice {
  const device = trafficDevices.find((candidate) => candidate === value);
  if (!device) throw new BadRequestException("Choose a device");
  return device;
}
