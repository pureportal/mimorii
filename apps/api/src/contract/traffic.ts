import { trafficDevices, webVitalRatings } from "@mimorii/contracts";
import { cursorQuery, entity, id, operation, page, timestamp } from "@pureportal/api";
import * as z from "zod";
import { teamId, teamQuery, UNTRUSTED } from "./shared.js";

const TAG = "Traffic";
const AREA = "traffic";

const trafficSiteId = id.describe("Website ID. Find websites with list_traffic_sites.");
const visitorText = z.string().describe(UNTRUSTED);
const count = z.number().int().min(0);
const domains = z
  .array(z.string().min(1).max(253))
  .min(1)
  .max(20)
  .describe("Domains that may send traffic, such as example.com. Subdomains are included.");
const pagePath = z
  .string()
  .min(1)
  .max(300)
  .regex(/^\//)
  .describe("Page path such as /pricing. Find paths in get_traffic_report.");
const device = z.enum(trafficDevices);
const window = {
  from: timestamp.optional().describe("Window start. Defaults to 7 days before `to`."),
  to: timestamp
    .optional()
    .describe("Window end. Defaults to now. A window spans at most 400 days."),
};

export const trafficSite = entity({
  teamId,
  resourceId: id,
  publicKey: z.string().describe("Site key for the tracking script."),
  domains: z.array(z.string()),
  heatmapsEnabled: z.boolean(),
  lastEventAt: timestamp.nullable(),
  visitorsToday: count,
  visitsToday: count
    .nullable()
    .describe("Visits the web server counted today, including visitors who are not measured."),
  liveVisitors: count.describe("Visitors in the last 5 minutes."),
});

const totals = z.object({
  visitors: count,
  returningVisitors: count
    .nullable()
    .describe("Visitors who came back. Null unless visitors agreed to be recognized."),
  pageviews: count,
  sessions: count,
  bounceRate: z.number().nullable().describe("Percent of single-page sessions."),
  averageEngagementMs: z.number().int().nullable(),
});

const breakdownRow = z.object({ value: visitorText, visitors: count, pageviews: count });

const pageLoadCounts = z.object({ visits: count, pageviews: count });
const pageLoadRows = z.array(pageLoadCounts.extend({ value: visitorText }));

const pageLoads = z.object({
  totals: pageLoadCounts,
  previousTotals: pageLoadCounts.describe("Totals of the preceding window of the same length."),
  series: z.array(pageLoadCounts.extend({ bucket: timestamp })),
  pages: pageLoadRows,
  entryPages: pageLoadRows,
  referrers: pageLoadRows,
  campaigns: pageLoadRows,
  countries: pageLoadRows,
  devices: pageLoadRows,
  browsers: pageLoadRows,
  operatingSystems: pageLoadRows,
  languages: pageLoadRows,
});

export const trafficReport = z.object({
  from: timestamp,
  to: timestamp,
  granularity: z.enum(["hour", "day"]),
  pageLoads: pageLoads
    .nullable()
    .describe(
      "All page loads the web server reported, including visitors who did not agree to be measured. The other figures cover measured visitors only. Null when the server reports none."
    ),
  totals,
  previousTotals: totals.describe("Totals of the preceding window of the same length."),
  series: z.array(z.object({ bucket: timestamp, visitors: count, pageviews: count })),
  pages: z.array(
    z.object({
      path: visitorText,
      visitors: count,
      pageviews: count,
      averageEngagementMs: z.number().int().nullable(),
      averageScrollDepth: z.number().int().nullable().describe("Percent of the page."),
    })
  ),
  entryPages: z.array(breakdownRow),
  referrers: z.array(breakdownRow),
  campaigns: z.array(breakdownRow),
  countries: z.array(breakdownRow).describe("ISO country codes, or Unknown."),
  devices: z.array(breakdownRow),
  browsers: z.array(breakdownRow),
  operatingSystems: z.array(breakdownRow),
  languages: z.array(breakdownRow),
  events: z.array(
    z.object({
      name: visitorText,
      count,
      visitors: count,
      properties: z
        .array(z.object({ name: visitorText, value: visitorText, count }))
        .describe("The five most frequent values of each property."),
    })
  ),
  vitals: z.array(
    z.object({
      name: z.enum(["lcp", "inp", "cls", "fcp", "ttfb"]),
      p75: z.number().describe("75th percentile; milliseconds, or a score for cls."),
      samples: count,
      rating: z.enum(webVitalRatings),
    })
  ),
  errors: z.array(
    z.object({
      message: visitorText,
      count,
      visitors: count,
      source: visitorText.nullable(),
      path: visitorText.nullable(),
      lastSeenAt: timestamp,
    })
  ),
});

export const trafficLive = z.object({
  visitors: count,
  pages: z.array(z.object({ path: visitorText, visitors: count })),
});

export const trafficHeatmap = z.object({
  path: z.string(),
  device,
  pageviews: count,
  clicks: count,
  rageClicks: count,
  elements: z.array(
    z.object({
      selector: visitorText,
      label: visitorText.nullable(),
      clicks: count,
      rageClicks: count,
    })
  ),
  scroll: z.array(
    z.object({
      depth: z.number().int().describe("Percent of the page reached."),
      pageviews: count,
    })
  ),
});

export type TrafficSite = z.infer<typeof trafficSite>;
export type TrafficReport = z.infer<typeof trafficReport>;
export type TrafficLive = z.infer<typeof trafficLive>;
export type TrafficHeatmap = z.infer<typeof trafficHeatmap>;

export const trafficContract = {
  list: operation({
    method: "GET",
    path: "/traffic-sites",
    operationId: "list_traffic_sites",
    summary: "List tracked websites",
    description: "Lists a team's tracked websites with today's and live visitor counts.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(trafficSite)),
  create: operation({
    method: "POST",
    path: "/traffic-sites",
    operationId: "create_traffic_site",
    summary: "Track a website",
    description:
      "Starts tracking visits for a resource. Without domains, the domains of its HTTP checks are used.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
  })
    .input(
      z.object({
        teamId,
        resourceId: id.describe("Resource ID. Find resources with search_resources."),
        domains: domains.optional(),
      })
    )
    .output(trafficSite),
  get: operation({
    method: "GET",
    path: "/traffic-sites/{trafficSiteId}",
    operationId: "get_traffic_site",
    summary: "Get a tracked website",
    description: "Returns a tracked website with its site key and domains.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ trafficSiteId }))
    .output(trafficSite),
  update: operation({
    method: "PATCH",
    path: "/traffic-sites/{trafficSiteId}",
    operationId: "update_traffic_site",
    summary: "Update a tracked website",
    description:
      "Changes the domains or turns heatmaps on or off. Turning heatmaps off deletes the recorded clicks.",
    tag: TAG,
    area: AREA,
  })
    .input(
      z.object({
        trafficSiteId,
        domains: domains.optional(),
        heatmapsEnabled: z.boolean().optional(),
      })
    )
    .output(trafficSite),
  remove: operation({
    method: "DELETE",
    path: "/traffic-sites/{trafficSiteId}",
    operationId: "delete_traffic_site",
    summary: "Stop tracking a website",
    description: "Deletes a tracked website and all its recorded visits.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ trafficSiteId }))
    .output(z.void()),
  report: operation({
    method: "GET",
    path: "/traffic-sites/{trafficSiteId}/report",
    operationId: "get_traffic_report",
    summary: "Get a traffic report",
    description:
      "Summarizes all page loads, visitors, pages, referrers, campaigns, countries, devices, events, web vitals and JavaScript errors in a time window, with totals of the preceding window.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ trafficSiteId, ...window }))
    .output(trafficReport),
  heatmap: operation({
    method: "GET",
    path: "/traffic-sites/{trafficSiteId}/heatmap",
    operationId: "get_traffic_heatmap",
    summary: "Get a page heatmap",
    description: "Returns the most clicked elements and scroll depth of one page on one device.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ trafficSiteId, path: pagePath, device, ...window }))
    .output(trafficHeatmap),
  live: operation({
    method: "GET",
    path: "/traffic-sites/{trafficSiteId}/live",
    operationId: "get_live_traffic",
    summary: "Get live visitors",
    description: "Returns visitors of the last 5 minutes and their pages.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ trafficSiteId }))
    .output(trafficLive),
  heatmapLink: operation({
    method: "POST",
    path: "/traffic-sites/{trafficSiteId}/heatmap-link",
    operationId: "create_heatmap_link",
    summary: "Create a heatmap link",
    description:
      "Creates a link that opens the page with its click overlay. Anyone with the link sees the overlay for one hour.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ trafficSiteId, path: pagePath, device }))
    .output(z.object({ url: z.url(), expiresAt: timestamp })),
};
