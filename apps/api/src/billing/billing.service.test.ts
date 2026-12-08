import { HttpException } from "@nestjs/common";
import { PAYMENTS_UNAVAILABLE_MESSAGE } from "@pureportal/billing";
import { describe, expect, it } from "vitest";
import { billingService, FakeHub, memoryStorage, plusLicence } from "./billing.fixtures.js";
import { EntitlementRequiredException } from "./billing.service.js";

describe("BillingService", () => {
  it("runs on Free without a hub and gates paid features", async () => {
    const hub = new FakeHub();
    hub.down = true;
    const billing = billingService({ hub });

    expect((await billing.snapshot()).plan).toBe("free");
    await expect(billing.require("slo")).rejects.toBeInstanceOf(EntitlementRequiredException);
    await expect(
      billing.requireCapacity("statuspages.count", "statuspages.unlimited", 0)
    ).resolves.toBeUndefined();
    await expect(
      billing.requireCapacity("statuspages.count", "statuspages.unlimited", 1)
    ).rejects.toMatchObject({ status: 402 });
    expect((await billing.plan("web")).plan).toBe("free");
    expect(hub.requests).toEqual([]);
  });

  it("grants Plus from a valid licence token", async () => {
    const billing = billingService({ storage: memoryStorage(plusLicence()) });

    await expect(billing.require("teams.multiple")).resolves.toBeUndefined();
    await expect(billing.withinLimit("teams.count", 50)).resolves.toBe(true);
  });

  it("falls back to Free when the licence token has expired", async () => {
    const storage = memoryStorage(plusLicence(-3_600));
    const billing = billingService({ storage });

    expect((await billing.snapshot()).plan).toBe("free");
    await expect(billing.require("maintenance.windows")).rejects.toBeInstanceOf(
      EntitlementRequiredException
    );
    expect(storage.value?.holderId).toBeDefined();
  });

  it("registers on the first checkout and activates Plus once the hub completes it", async () => {
    const hub = new FakeHub();
    const storage = memoryStorage();
    const billing = billingService({ hub, storage });

    const checkout = await billing.checkout("mimorii.plus.monthly.v1");
    expect(storage.value?.holderId).toBeDefined();
    expect(checkout.status).toBe("open");
    expect((await billing.checkoutStatus(checkout.intentId)).status).toBe("open");

    hub.complete(checkout.intentId);
    expect((await billing.checkoutStatus(checkout.intentId)).status).toBe("completed");
    await expect(billing.require("slo")).resolves.toBeUndefined();
    expect(hub.requests[0]).toBe("POST /holders/register");
  });

  it("issues a Google Play purchase binding for the installation", async () => {
    const billing = billingService();

    await expect(billing.googlePlayPurchaseIds("mimorii.plus.monthly.v1")).resolves.toMatchObject({
      obfuscatedProfileId: "binding-hash",
      binding: "binding-1",
    });
  });

  it("reports payments as unavailable when the hub is down", async () => {
    const hub = new FakeHub();
    hub.down = true;
    const billing = billingService({ hub });

    const error = await billing.restore().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(503);
    expect((error as HttpException).message).toBe(PAYMENTS_UNAVAILABLE_MESSAGE);
  });

  it("lists the catalogue offers for the requested channel", async () => {
    const plan = await billingService().plan("web");

    expect(plan.offers.map((offer) => offer.offerId)).toEqual([
      "mimorii.plus.monthly.v1",
      "mimorii.plus.lifetime.v1",
    ]);
  });
});
