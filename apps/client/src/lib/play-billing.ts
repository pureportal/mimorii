import type { BillingPurchaseIds } from "@mimorii/contracts";
import type { StorePurchaseStatus } from "@pureportal/billing-react";
import { invoke } from "@tauri-apps/api/core";
import { api, jsonBody } from "./api";

interface PlayResult {
  productId: string;
  status: StorePurchaseStatus;
}

function purchaseIds(offerId?: string): Promise<BillingPurchaseIds> {
  return api<BillingPurchaseIds>("/billing/google-play/purchase-ids", {
    method: "POST",
    ...jsonBody(offerId === undefined ? {} : { offerId }),
  });
}

async function invokePlay<T>(command: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(`plugin:pureportal-play-billing|${command}`, args);
  } catch (error) {
    if (error instanceof Error) throw error;
    const message =
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
        ? error.message
        : "Google Play purchase failed";
    throw new Error(message, { cause: error });
  }
}

export async function purchaseOnPlay(offerId: string): Promise<StorePurchaseStatus> {
  const ids = await purchaseIds(offerId);
  return (await invokePlay<PlayResult>("purchase_bound", { offerId, ids })).status;
}

export async function restoreOnPlay(): Promise<void> {
  await invokePlay<PlayResult[]>("restore_bound", { ids: await purchaseIds() });
}
