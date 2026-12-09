import { describe, expect, it } from "vitest";
import {
  assertSeedAccountConfigured,
  globalAdminSeedEnabled,
} from "../src/database/seed/global-admin.js";

describe("Global Administrator seeding", () => {
  it("enables the development seed and keeps production opt-in", () => {
    expect(globalAdminSeedEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(globalAdminSeedEnabled({ NODE_ENV: "production" })).toBe(false);
  });

  it("requires an explicit production account before granting access", () => {
    expect(() =>
      globalAdminSeedEnabled({
        NODE_ENV: "production",
        MIMORII_SEED_GLOBAL_ADMIN: "true",
      })
    ).toThrow(/requires MIMORII_SEED_EMAIL/);
    expect(
      globalAdminSeedEnabled({
        NODE_ENV: "production",
        MIMORII_SEED_GLOBAL_ADMIN: "true",
        MIMORII_SEED_EMAIL: "administrator@example.com",
      })
    ).toBe(true);
  });

  it("prevents the default account in every production seed", () => {
    expect(() => assertSeedAccountConfigured({ NODE_ENV: "production" })).toThrow(
      /requires MIMORII_SEED_EMAIL/
    );
    expect(() =>
      assertSeedAccountConfigured({
        NODE_ENV: "production",
        MIMORII_SEED_EMAIL: "administrator@example.com",
      })
    ).not.toThrow();
  });

  it("rejects invalid configuration", () => {
    expect(() => globalAdminSeedEnabled({ MIMORII_SEED_GLOBAL_ADMIN: "sometimes" })).toThrow(
      /must be true or false/
    );
  });
});
