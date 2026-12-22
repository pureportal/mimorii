import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseInitService } from "../src/database/database-init.service.js";
import type { DatabaseService } from "../src/database/database.service.js";
import type { IdentityService } from "../src/identity/identity.service.js";
import type { KitService } from "../src/pureportal/kit.service.js";
import { RetentionService } from "../src/retention/retention.service.js";

describe("retention", () => {
  const run = vi.fn(() => Promise.resolve({ changes: 0 }));
  const database = {
    run,
    transaction: vi.fn(async (action: () => Promise<void>) => action()),
  } as unknown as DatabaseService;
  const databaseInit = {
    waitUntilReady: vi.fn(() => Promise.resolve()),
  } as unknown as DatabaseInitService;
  const cleanup = vi.fn(() => Promise.resolve());
  const deleteOlderThan = vi.fn(() => Promise.resolve(0));
  const kit = {
    authorizationServer: { cleanup },
    auditStore: { deleteOlderThan },
  } as unknown as KitService;
  const maintain = vi.fn(() => Promise.resolve());
  const identity = { auth: { maintain } } as unknown as IdentityService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-13T00:00:00.000Z"));
    vi.clearAllMocks();
    delete process.env.MIMORII_RETENTION_ENABLED;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("prunes expired records with the configured retention windows", async () => {
    const service = new RetentionService(database, databaseInit, kit, identity);

    await service.prune();

    expect(cleanup).toHaveBeenCalledOnce();
    expect(maintain).toHaveBeenCalledOnce();
    expect(deleteOlderThan).toHaveBeenCalledWith(new Date("2026-07-14T00:00:00.000Z"));
    expect(run).toHaveBeenCalledWith(
      `DELETE FROM notification_endpoints
         WHERE (status = 'invalid' AND invalidated_at < ?) OR last_seen_at < ?`,
      "2026-02-14T00:00:00.000Z",
      "2025-11-16T00:00:00.000Z"
    );
    expect(run).toHaveBeenCalledWith(
      "DELETE FROM mobile_device_statuses WHERE received_at < ?",
      "2026-05-15T00:00:00.000Z"
    );
    expect(run).toHaveBeenCalledWith(
      "DELETE FROM check_result_hourly WHERE bucket_start < ?",
      "2025-08-13T00:00:00.000Z"
    );
  });

  it("only removes expired visitor salts, alerts, registrations and tool calls when retention is disabled", async () => {
    process.env.MIMORII_RETENTION_ENABLED = "false";
    const service = new RetentionService(database, databaseInit, kit, identity);

    await service.prune();

    expect(run).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledOnce();
    expect(deleteOlderThan).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith(expect.stringContaining("DELETE FROM traffic_salts"));
    expect(run).toHaveBeenCalledWith(expect.stringContaining("DELETE FROM connected_app_alerts"));
  });
});
