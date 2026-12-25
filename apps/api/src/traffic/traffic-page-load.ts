import type { TrafficDevice } from "@mimorii/contracts";
import {
  campaignFrom,
  normalizePath,
  referrerHost,
  type Campaign,
} from "@pureportal/analytics/privacy";
import type { IncomingHttpHeaders } from "node:http";
import { isBot, languageCode, parseUrl, parseUserAgent } from "./traffic-request.js";

export const countDimensions = [
  "path",
  "referrer",
  "campaign",
  "country",
  "device",
  "browser",
  "os",
  "language",
] as const;
export type CountDimension = (typeof countDimensions)[number];

export interface PageLoad {
  host: string;
  startsVisit: boolean;
  values: Partial<Record<CountDimension, string>>;
}

export function parsePageLoad(headers: IncomingHttpHeaders): PageLoad | null {
  const read = (name: string): string => {
    const value = headers[name];
    return typeof value === "string" ? value : "";
  };
  const userAgent = read("user-agent");
  const url = parseUrl(read("x-original-url"));
  const isPrefetch = `${read("sec-purpose")} ${read("purpose")}`.includes("prefetch");
  if (!url || read("sec-fetch-dest") !== "document" || isPrefetch || isBot(userAgent)) return null;
  const startsVisit = ["none", "cross-site"].includes(read("sec-fetch-site"));
  const { browser, os } = parseUserAgent(userAgent);
  const campaign = campaignFrom(url.search);
  return {
    host: url.hostname,
    startsVisit,
    values: {
      path: normalizePath(url.pathname),
      ...(startsVisit && {
        referrer: campaign.source ?? referrerHost(read("referer"), url.hostname) ?? "Direct",
      }),
      campaign: campaignName(campaign),
      country: countryCode(read("x-visitor-country")),
      device: deviceFromUserAgent(userAgent),
      browser,
      os,
      language: languageCode(read("accept-language").split(/[,;]/)[0]) ?? undefined,
    },
  };
}

export function campaignName({ source, medium, name }: Campaign): string | undefined {
  return medium || name ? [source, medium, name].filter(Boolean).join(" / ") : undefined;
}

function countryCode(value: string): string | undefined {
  return /^[A-Z]{2}$/.test(value) && value !== "XX" ? value : undefined;
}

function deviceFromUserAgent(userAgent: string): TrafficDevice {
  if (/iPad|Tablet|Android(?!.*Mobile)/.test(userAgent)) return "tablet";
  return /Mobile|iPhone|iPod/.test(userAgent) ? "mobile" : "desktop";
}
