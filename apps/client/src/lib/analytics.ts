import type { AnalyticsConfig } from "@pureportal/analytics";

const element = document.querySelector<HTMLMetaElement>('meta[name="analytics"]');

export const analyticsConfig: AnalyticsConfig | null = element
  ? (JSON.parse(element.content) as AnalyticsConfig)
  : null;
