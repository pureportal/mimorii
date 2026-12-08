export const trafficDevices = ["desktop", "tablet", "mobile"] as const;
export type TrafficDevice = (typeof trafficDevices)[number];

export const webVitalNames = ["LCP", "INP", "CLS", "FCP", "TTFB"] as const;
export type WebVitalName = (typeof webVitalNames)[number];

export const webVitalThresholds: Record<WebVitalName, { good: number; poor: number }> = {
  LCP: { good: 2_500, poor: 4_000 },
  INP: { good: 200, poor: 500 },
  CLS: { good: 0.1, poor: 0.25 },
  FCP: { good: 1_800, poor: 3_000 },
  TTFB: { good: 800, poor: 1_800 },
};

export const webVitalRatings = ["good", "needs_improvement", "poor"] as const;
export type WebVitalRating = (typeof webVitalRatings)[number];

export function rateWebVital(name: WebVitalName, value: number): WebVitalRating {
  const threshold = webVitalThresholds[name];
  if (value <= threshold.good) return "good";
  return value <= threshold.poor ? "needs_improvement" : "poor";
}

export const trafficRetention = { eventDays: 395, clickDays: 90 } as const;

export interface TrafficHeatmapPoint {
  selector: string;
  x: number;
  y: number;
  clicks: number;
  rageClicks: number;
}

export interface TrafficHeatmapOverlay {
  path: string;
  device: TrafficDevice;
  points: TrafficHeatmapPoint[];
}
