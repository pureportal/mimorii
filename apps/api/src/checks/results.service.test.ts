import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResultsService } from "./results.service.js";

const checkedAt = "2026-08-13T12:00:00.000Z";
const result = {
  status: "degraded" as const,
  latencyMs: null,
  statusCode: null,
  message: "Host storage reached 82%",
  metrics: { usedPercent: 82 },
  checkedAt,
};

function check(status: "up" | "degraded" | "down", overrides: Record<string, unknown> = {}) {
  return {
    id: "check-1",
    team_id: "team-1",
    resource_id: "resource-1",
    resource_name: "Database",
    name: "Host health",
    type: "host" as const,
    config_json: "{}",
    interval_seconds: 60,
    timeout_ms: 5_000,
    failure_threshold: 1,
    recovery_threshold: 1,
    enabled: 1,
    current_status: status,
    consecutive_failures: 0,
    consecutive_successes: 0,
    last_latency_ms: null,
    last_checked_at: null,
    next_check_at: null,
    created_at: checkedAt,
    updated_at: checkedAt,
    ...overrides,
  };
}

describe("result notification transitions", () => {
  const database = {
    all: vi.fn(),
    get: vi.fn(),
    run: vi.fn().mockResolvedValue({ changes: 1 }),
    transaction: vi.fn(async (action: () => Promise<void>) => action()),
  };
  const incidents = {
    openForCheck: vi.fn(),
    resolveForCheck: vi.fn().mockResolvedValue(false),
  };
  const maintenance = { suppressesNotifications: vi.fn().mockResolvedValue(false) };
  const notifications = { enqueue: vi.fn().mockResolvedValue([]) };
  const technologies = { observeHttp: vi.fn() };
  const createService = () =>
    new ResultsService(
      database as never,
      incidents as never,
      maintenance as never,
      notifications as never,
      technologies as never,
      { publish: vi.fn().mockResolvedValue(undefined) } as never
    );

  beforeEach(() => {
    vi.clearAllMocks();
    database.run.mockResolvedValue({ changes: 1 });
    database.transaction.mockImplementation(async (action: () => Promise<void>) => action());
    maintenance.suppressesNotifications.mockResolvedValue(false);
    incidents.openForCheck.mockResolvedValue(null);
    incidents.resolveForCheck.mockResolvedValue(false);
  });

  it("preserves host maintenance findings in history and incidents", async () => {
    database.get.mockResolvedValue(check("up"));
    const metrics = {
      "maintenance.securityUpdates.status": "critical",
      "maintenance.securityUpdates.detail": "2 pending: openssl 3.0.1 -> 3.0.2",
      "maintenance.updateData.status": "unavailable",
      pendingSecurityUpdateCount: 2,
    };
    await createService().record("check-1", {
      ...result,
      status: "down",
      message: "Security updates: 2 pending",
      metrics,
    });
    expect(database.run).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO check_results"),
      expect.any(String),
      "check-1",
      "down",
      null,
      null,
      "Security updates: 2 pending",
      JSON.stringify(metrics),
      checkedAt
    );
    expect(incidents.openForCheck).toHaveBeenCalledWith(
      "check-1",
      expect.any(String),
      "Security updates: 2 pending",
      checkedAt,
      expect.objectContaining({ metrics })
    );
  });

  it("sends one warning when a check enters degraded", async () => {
    database.get.mockResolvedValue(check("up"));
    const service = createService();
    await service.record("check-1", result);
    expect(database.get).toHaveBeenCalledWith(expect.stringContaining("FOR UPDATE"), "check-1");
    expect(notifications.enqueue).toHaveBeenCalledOnce();
    expect(notifications.enqueue).toHaveBeenCalledWith(
      "team-1",
      "check.degraded",
      expect.objectContaining({ severity: "warning", metrics: { usedPercent: 82 } })
    );
  });

  it("does not repeat a warning while the check remains degraded", async () => {
    database.get.mockResolvedValue(check("degraded"));
    const service = createService();
    await service.record("check-1", result);
    expect(notifications.enqueue).not.toHaveBeenCalled();
  });

  it("does not notify when a breach clears before confirmation", async () => {
    database.get.mockResolvedValueOnce(check("up", { failure_threshold: 2 })).mockResolvedValueOnce(
      check("up", {
        failure_threshold: 2,
        consecutive_failures: 1,
        last_checked_at: checkedAt,
      })
    );
    const service = createService();

    await service.record("check-1", result);
    await service.record("check-1", {
      ...result,
      status: "up",
      message: null,
      metrics: {},
      checkedAt: "2026-08-13T12:00:30.000Z",
    });

    expect(notifications.enqueue).not.toHaveBeenCalled();
    expect(incidents.openForCheck).not.toHaveBeenCalled();
    expect(incidents.resolveForCheck).not.toHaveBeenCalled();
  });

  it("notifies once when a breach reaches confirmation", async () => {
    database.get.mockResolvedValueOnce(check("up", { failure_threshold: 2 })).mockResolvedValueOnce(
      check("up", {
        failure_threshold: 2,
        consecutive_failures: 1,
        last_checked_at: checkedAt,
      })
    );
    const service = createService();

    await service.record("check-1", result);
    await service.record("check-1", {
      ...result,
      checkedAt: "2026-08-13T12:00:30.000Z",
    });

    expect(notifications.enqueue).toHaveBeenCalledOnce();
    expect(notifications.enqueue).toHaveBeenCalledWith(
      "team-1",
      "check.degraded",
      expect.objectContaining({ severity: "warning" })
    );
  });

  it("opens an incident only after a sustained down breach", async () => {
    database.get.mockResolvedValueOnce(check("up", { failure_threshold: 2 })).mockResolvedValueOnce(
      check("up", {
        failure_threshold: 2,
        consecutive_failures: 1,
        last_checked_at: checkedAt,
      })
    );
    const service = createService();
    incidents.openForCheck.mockResolvedValue("incident-1");

    await service.record("check-1", { ...result, status: "down" });
    const alarmResult = await service.record("check-1", {
      ...result,
      status: "down",
      checkedAt: "2026-08-13T12:00:30.000Z",
    });

    expect(incidents.openForCheck).toHaveBeenCalledOnce();
    expect(alarmResult.triggeredIncidentId).toBe("incident-1");
    expect(notifications.enqueue).not.toHaveBeenCalled();
  });

  it("associates history with the exact result that opened an incident", async () => {
    database.all.mockResolvedValue([
      {
        id: "result-2",
        check_id: "check-1",
        triggered_incident_id: "incident-1",
        status: "down",
        latency_ms: null,
        status_code: null,
        message: "CPU reached 96%",
        metrics_json: JSON.stringify({ cpuPercent: 96 }),
        checked_at: "2026-08-13T12:00:30.000Z",
      },
    ]);

    const history = await createService().history("check-1", { limit: 500 });

    expect(database.all).toHaveBeenCalledWith(
      expect.stringContaining("LEFT JOIN incidents i ON i.opening_result_id = cr.id"),
      "check-1",
      500
    );
    expect(history[0]).toMatchObject({
      id: "result-2",
      triggeredIncidentId: "incident-1",
      checkedAt: "2026-08-13T12:00:30.000Z",
    });
  });

  it("records a stale result without changing state or sending a notification", async () => {
    database.get.mockResolvedValue({
      ...check("up"),
      last_checked_at: "2026-08-13T12:01:00.000Z",
    });
    const service = createService();
    await service.record("check-1", result);
    expect(database.run).toHaveBeenCalledOnce();
    expect(notifications.enqueue).not.toHaveBeenCalled();
    expect(technologies.observeHttp).not.toHaveBeenCalled();
  });

  it("sends an informational recovery after a degraded threshold clears", async () => {
    database.get.mockResolvedValue(check("degraded"));
    const service = createService();
    await service.record("check-1", { ...result, status: "up", message: null, metrics: {} });
    expect(notifications.enqueue).toHaveBeenCalledWith(
      "team-1",
      "check.recovered",
      expect.objectContaining({ severity: "info", status: "up" })
    );
  });

  it("uses the incident recovery notification after an outage", async () => {
    database.get.mockResolvedValue(check("down"));
    incidents.resolveForCheck.mockResolvedValue(true);
    const service = createService();
    await service.record("check-1", { ...result, status: "up", message: null, metrics: {} });
    expect(incidents.resolveForCheck).toHaveBeenCalledOnce();
    expect(notifications.enqueue).not.toHaveBeenCalled();
  });
});
