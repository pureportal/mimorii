import { describe, expect, it, vi } from "vitest";
import { billingService, memoryStorage, plusLicence } from "../billing/billing.fixtures.js";
import type { AuditService } from "../common/audit.service.js";
import type { DatabaseService } from "../database/database.service.js";
import { defaultNotificationPolicyName } from "../notifications/default-notification-policy.js";
import type { TeamAccessService } from "./team-access.service.js";
import type { TeamLogosService } from "./team-logos.service.js";
import { TeamsService } from "./teams.service.js";

function setup(billing = billingService()) {
  const database = {
    all: vi.fn(),
    get: vi.fn(),
    run: vi.fn(async (..._parameters: unknown[]) => ({ changes: 1 })),
    transaction: vi.fn(async (action: () => Promise<unknown>) => action()),
  };
  const access = {
    require: vi.fn(async () => ({ role: "owner" })),
    limitToApiTokenScope: vi.fn((teams: unknown[]) => teams),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const logos = {
    prepare: vi.fn(async (input: Buffer) => Buffer.concat([Buffer.from("prepared:"), input])),
    store: vi.fn(async () => "2026-08-26T12:00:00.000Z"),
  };
  const teams = new TeamsService(
    database as unknown as DatabaseService,
    access as unknown as TeamAccessService,
    audit as unknown as AuditService,
    logos as unknown as TeamLogosService,
    billing
  );
  return { access, audit, database, logos, teams };
}

describe("TeamsService", () => {
  it("returns pages of team entities with logo revisions", async () => {
    const { database, teams } = setup();
    database.all.mockResolvedValueOnce([
      {
        id: "team-1",
        name: "Operations",
        role: "admin",
        logo_updated_at: "2026-08-26T10:00:00.000Z",
        logs_enabled: true,
        created_at: "2026-08-20T10:00:00.000Z",
        updated_at: "2026-08-22T10:00:00.000Z",
      },
    ]);

    await expect(
      teams.list("user-1", { limit: 2, after: { title: "Infra", id: "team-0" } })
    ).resolves.toEqual([
      {
        id: "team-1",
        uri: "mimorii://team/team-1",
        webUrl: expect.stringMatching(/\/open\/team\/team-1$/),
        title: "Operations",
        role: "admin",
        logoUpdatedAt: "2026-08-26T10:00:00.000Z",
        logsEnabled: true,
        createdAt: "2026-08-20T10:00:00.000Z",
        updatedAt: "2026-08-22T10:00:00.000Z",
      },
    ]);
    const [sql, ...parameters] = database.all.mock.calls[0]!;
    expect(sql).toContain("(LOWER(t.name), t.id) > (LOWER(?), ?)");
    expect(parameters).toEqual(["user-1", "Infra", "team-0", 2]);
  });

  it("creates a team with the default notification policy", async () => {
    const { audit, database, teams } = setup();
    database.get.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({
      id: "team-1",
      name: "Operations",
      role: "owner",
      logo_updated_at: null,
      logs_enabled: false,
      created_at: "2026-08-20T10:00:00.000Z",
      updated_at: "2026-08-20T10:00:00.000Z",
    });

    await expect(teams.create("user-1", { title: " Operations " })).resolves.toMatchObject({
      title: "Operations",
      role: "owner",
      logoUpdatedAt: null,
    });

    expect(database.run.mock.calls[0]?.[2]).toBe("Operations");
    expect(database.transaction).toHaveBeenCalledOnce();
    const defaultRule = database.run.mock.calls.find(([sql]) =>
      String(sql).includes("INSERT INTO notification_policies")
    );
    expect(defaultRule?.[3]).toBe(defaultNotificationPolicyName);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "team.created" }));
  });

  it("stores a prepared logo for team admins", async () => {
    const { access, audit, logos, teams } = setup();

    await expect(teams.replaceLogo("user-1", "team-1", Buffer.from("logo"))).resolves.toBe(
      "2026-08-26T12:00:00.000Z"
    );

    expect(access.require).toHaveBeenCalledWith("user-1", "team-1", "admin");
    expect(logos.store).toHaveBeenCalledWith("team-1", Buffer.from("prepared:logo"));
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "team.logo_updated", subjectId: "team-1" })
    );
  });

  it("requires Plus for a second team", async () => {
    const { database, teams } = setup();
    database.get.mockResolvedValueOnce({ count: 1 });

    await expect(teams.create("user-1", { title: "Second" })).rejects.toMatchObject({
      status: 402,
    });
    expect(database.transaction).not.toHaveBeenCalled();
  });

  it("creates further teams with Plus", async () => {
    const { database, teams } = setup(billingService({ storage: memoryStorage(plusLicence()) }));
    database.get.mockResolvedValueOnce({ count: 3 }).mockResolvedValueOnce({
      id: "team-4",
      name: "Fourth",
      role: "owner",
      logo_updated_at: null,
      logs_enabled: false,
      created_at: "2026-08-20T10:00:00.000Z",
      updated_at: "2026-08-20T10:00:00.000Z",
    });

    await expect(teams.create("user-1", { title: "Fourth" })).resolves.toMatchObject({
      title: "Fourth",
    });
  });
});
