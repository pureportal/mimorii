import { BadRequestException } from "@nestjs/common";

export const DAY_MS = 86_400_000;

export interface TrafficWindow {
  from: Date;
  to: Date;
}

export type TrafficGranularity = "hour" | "day";

export function parseWindow(range: { from?: string; to?: string }): TrafficWindow {
  const to = range.to ? new Date(range.to) : new Date();
  const from = range.from ? new Date(range.from) : new Date(to.getTime() - 7 * DAY_MS);
  if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime()) || from >= to) {
    throw new BadRequestException("Choose a valid time range");
  }
  if (to.getTime() - from.getTime() > 400 * DAY_MS) {
    throw new BadRequestException("Choose a range of up to 400 days");
  }
  return { from, to };
}

export function previousWindow({ from, to }: TrafficWindow): TrafficWindow {
  return { from: new Date(2 * from.getTime() - to.getTime()), to: from };
}

export function granularityOf({ from, to }: TrafficWindow): TrafficGranularity {
  return to.getTime() - from.getTime() <= 2 * DAY_MS ? "hour" : "day";
}
