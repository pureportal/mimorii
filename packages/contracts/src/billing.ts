export const billingEntitlements = [
  "statuspages.unlimited",
  "slo",
  "maintenance.windows",
  "routing.advanced",
  "logs.pattern_alerts",
  "teams.multiple",
] as const;
export type BillingEntitlement = (typeof billingEntitlements)[number];

export type BillingLimit = "statuspages.count" | "teams.count";

export type BillingChannel = "web" | "google-play";
