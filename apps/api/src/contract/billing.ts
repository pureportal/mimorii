import { operation, timestamp } from "@pureportal/api";
import * as z from "zod";

const TAG = "Billing";
const AREA = "account";
const REASON = "Plans and purchases are managed by people in the signed-in Mimorii app";
const access = { access: "session", mcp: "excluded", reason: REASON } as const;

export const billingChannels = ["web", "google_play"] as const;
const offerId = z.string().min(1).max(100);
const intentId = z.string().min(1).max(200);

const billingOffer = z.object({
  offerId: z.string(),
  plan: z.enum(["plus", "pro", "business"]),
  kind: z.enum(["subscription", "one_time"]),
  interval: z.enum(["month", "year"]).nullable(),
  price: z.object({ amountMinor: z.number().int(), currency: z.string().length(3) }),
});

export const billingPlan = z.object({
  plan: z.enum(["free", "plus", "pro", "business"]),
  entitlements: z.array(z.string()),
  limits: z.record(z.string(), z.number().int().nullable()),
  validUntil: timestamp.nullable(),
  offers: z.array(billingOffer),
});

export const billingCheckout = z.object({
  intentId: z.string(),
  url: z.url(),
  status: z.enum(["open", "checkout", "completed", "expired", "refused", "refunded"]),
});

export const billingPurchaseIds = z.object({
  obfuscatedAccountId: z.string(),
  obfuscatedProfileId: z.string(),
  binding: z.string(),
  expiresAt: timestamp,
});

export type BillingPlan = z.infer<typeof billingPlan>;
export type BillingCheckout = z.infer<typeof billingCheckout>;
export type BillingPurchaseIds = z.infer<typeof billingPurchaseIds>;

export const billingContract = {
  plan: operation({
    method: "GET",
    path: "/billing-plans/current",
    operationId: "get_billing_plan",
    summary: "Get the billing plan",
    description:
      "Reads this installation's plan, its entitlements and limits, and the offers for a purchase channel.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({ channel: z.enum(billingChannels).default("web") }))
    .output(billingPlan),
  createCheckout: operation({
    method: "POST",
    path: "/checkouts",
    operationId: "create_checkout",
    summary: "Start a checkout",
    description: "Starts a browser checkout for an offer. Global administrators only.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    ...access,
  })
    .input(z.object({ offerId }))
    .output(billingCheckout),
  checkout: operation({
    method: "GET",
    path: "/checkouts/{intentId}",
    operationId: "get_checkout",
    summary: "Get a checkout",
    description:
      "Reads the status of a checkout and refreshes the licence once it completed. Global administrators only.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({ intentId }))
    .output(billingCheckout),
  restorePurchases: operation({
    method: "POST",
    path: "/purchase-restorations",
    operationId: "restore_purchases",
    summary: "Restore purchases",
    description:
      "Returns a link that restores earlier purchases to this installation. Global administrators only.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({}))
    .output(z.object({ url: z.url() })),
  googlePlayPurchaseIds: operation({
    method: "POST",
    path: "/google-play-purchase-ids",
    operationId: "create_google_play_purchase_ids",
    summary: "Create Google Play purchase IDs",
    description:
      "Issues the obfuscated account and profile IDs that bind a Google Play purchase to this installation. Global administrators only.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({ offerId: offerId.optional() }))
    .output(billingPurchaseIds),
};
