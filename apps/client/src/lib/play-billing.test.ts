import type { BillingPurchaseIds } from "@mimorii/contracts";
import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { createBillingSource } from "./billing";

vi.mock("./runtime", () => ({ applicationRuntime: "android-client" }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("./api", () => ({
  api: vi.fn(),
  jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
}));

const apiMock = vi.mocked(api);
const invokeMock = vi.mocked(invoke);
const ids: BillingPurchaseIds = {
  obfuscatedAccountId: "acc",
  obfuscatedProfileId: "prof",
  binding: "b1",
  expiresAt: "2026-12-08T12:00:00Z",
};

describe("Google Play billing source", () => {
  beforeEach(() => {
    apiMock.mockReset();
    invokeMock.mockReset();
    apiMock.mockResolvedValue(ids);
  });

  it("buys with purchase IDs issued by the server", async () => {
    invokeMock.mockResolvedValue({ productId: "mimorii_plus", status: "completed", plan: "plus" });

    await expect(createBillingSource().checkout("mimorii.plus.monthly.v1")).resolves.toEqual({
      kind: "store",
      status: "completed",
    });
    expect(apiMock).toHaveBeenCalledWith("/billing/google-play/purchase-ids", {
      method: "POST",
      body: JSON.stringify({ offerId: "mimorii.plus.monthly.v1" }),
    });
    expect(invokeMock).toHaveBeenCalledWith("plugin:pureportal-play-billing|purchase_bound", {
      offerId: "mimorii.plus.monthly.v1",
      ids,
    });
  });

  it("restores with purchase IDs issued by the server", async () => {
    invokeMock.mockResolvedValue([]);

    await expect(createBillingSource().restore()).resolves.toEqual({ kind: "store" });
    expect(apiMock).toHaveBeenCalledWith("/billing/google-play/purchase-ids", {
      method: "POST",
      body: "{}",
    });
    expect(invokeMock).toHaveBeenCalledWith("plugin:pureportal-play-billing|restore_bound", {
      ids,
    });
  });

  it("reports plugin errors with their message", async () => {
    invokeMock.mockRejectedValue({ code: "play", message: "Billing unavailable" });

    await expect(createBillingSource().checkout("mimorii.plus.monthly.v1")).rejects.toThrow(
      "Billing unavailable"
    );
  });
});
