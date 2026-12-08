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

export type BillingPlanName = "free" | "plus" | "pro" | "business";

export interface BillingOffer {
  offerId: string;
  plan: Exclude<BillingPlanName, "free">;
  kind: "subscription" | "one_time";
  interval: "month" | "year" | null;
  price: { amountMinor: number; currency: string };
}

export interface BillingPlan {
  plan: BillingPlanName;
  entitlements: string[];
  limits: Record<string, number | null>;
  validUntil: string | null;
  offers: BillingOffer[];
}

export type BillingCheckoutStatus =
  | "open"
  | "checkout"
  | "completed"
  | "expired"
  | "refused"
  | "refunded";

export interface BillingCheckout {
  intentId: string;
  url: string;
  status: BillingCheckoutStatus;
}

export interface BillingPurchaseIds {
  obfuscatedAccountId: string;
  obfuscatedProfileId: string;
  binding: string;
  expiresAt: string;
}
