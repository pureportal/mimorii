import type { BillingChannel, BillingEntitlement, BillingLimit } from "@mimorii/contracts";
import type { BillingSource } from "@pureportal/billing-react";
import { useQuery } from "@tanstack/react-query";
import type { BillingCheckout, BillingPlan } from "../api/client";
import { api, jsonBody } from "./api";
import { purchaseOnPlay, restoreOnPlay } from "./play-billing";
import { applicationRuntime } from "./runtime";

export const billingApp = "mimorii";
export const billingChannel: BillingChannel =
  applicationRuntime === "android-client" ? "google-play" : "web";
export const billingPlanKey = ["billing-plan"] as const;

export function fetchBillingPlan(): Promise<BillingPlan> {
  const channel = billingChannel === "google-play" ? "google_play" : "web";
  return api<BillingPlan>(`/v1/billing-plans/current?channel=${channel}`);
}

export function createBillingSource(): BillingSource {
  return {
    app: billingApp,
    channel: billingChannel,
    plan: fetchBillingPlan,
    offers: async () =>
      (await fetchBillingPlan()).offers.map((offer) => ({
        ...offer,
        seatPrice: null,
        product: { store: "hub" as const },
      })),
    async checkout(offerId) {
      if (billingChannel === "google-play") {
        return { kind: "store", status: await purchaseOnPlay(offerId) };
      }
      const checkout = await api<BillingCheckout>("/v1/checkouts", {
        method: "POST",
        ...jsonBody({ offerId }),
      });
      return { kind: "browser", intentId: checkout.intentId, url: checkout.url };
    },
    async intentStatus(intentId) {
      return (await api<BillingCheckout>(`/v1/checkouts/${encodeURIComponent(intentId)}`)).status;
    },
    async restore() {
      if (billingChannel === "google-play") {
        await restoreOnPlay();
        return { kind: "store" };
      }
      const { url } = await api<{ url: string }>("/v1/purchase-restorations", {
        method: "POST",
        ...jsonBody({}),
      });
      return { kind: "browser", url };
    },
    open(url) {
      window.open(url, "_blank", "noopener");
    },
  };
}

export function useBillingPlan() {
  return useQuery({ queryKey: billingPlanKey, queryFn: fetchBillingPlan, staleTime: 60_000 });
}

export function useEntitlement(entitlement: BillingEntitlement): boolean | undefined {
  const plan = useBillingPlan();
  return plan.data ? plan.data.entitlements.includes(entitlement) : undefined;
}

export function useWithinLimit(limit: BillingLimit, used: number | undefined): boolean | undefined {
  const plan = useBillingPlan();
  if (!plan.data || used === undefined) return undefined;
  const maximum = plan.data.limits[limit];
  return maximum === null || maximum === undefined || used < maximum;
}
