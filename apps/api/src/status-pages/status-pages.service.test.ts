import { describe, expect, it, vi } from "vitest";
import { billingService, memoryStorage, plusLicence } from "../billing/billing.fixtures.js";
import type { BillingService } from "../billing/billing.service.js";
import type { AuditService } from "../common/audit.service.js";
import type { ResourceHealthService } from "../common/resource-health.service.js";
import type { DatabaseService } from "../database/database.service.js";
import type { IncidentsService } from "../incidents/incidents.service.js";
import type { MaintenanceService } from "../maintenance/maintenance.service.js";
import type { MailService } from "../mail/mail.service.js";
import type { TeamAccessService } from "../teams/team-access.service.js";
import { StatusPagesService } from "./status-pages.service.js";

describe("StatusPagesService", () => {
  it("publishes a critical resource as critical without declaring an outage", async () => {
    const database = {
      get: vi
        .fn()
        .mockResolvedValueOnce({
          id: "page-1",
          team_id: "team-1",
          name: "Status",
          slug: "status",
          published: 1,
          show_uptime: 1,
          created_at: "2026-08-25T11:00:00.000Z",
          updated_at: "2026-08-25T11:00:00.000Z",
          subscriber_count: 0,
        })
        .mockResolvedValueOnce({ updated_at: "2026-08-25T12:00:00.000Z" }),
      all: vi.fn(async (sql: string) => {
        if (sql.includes("SELECT resource_id FROM status_page_resources")) {
          return [{ resource_id: "resource-1" }];
        }
        if (sql.includes("status_page_resources spr JOIN resources")) {
          return [{ id: "resource-1", name: "Host", uptime_30d: 98.5 }];
        }
        if (sql.includes("FROM observations WHERE resource_id")) return [];
        throw new Error(`Unexpected query: ${sql}`);
      }),
    };
    const health = {
      forResources: vi.fn(async () => new Map([["resource-1", "critical"]])),
    };
    const service = new StatusPagesService(
      database as unknown as DatabaseService,
      {} as TeamAccessService,
      { forResources: vi.fn(async () => []) } as unknown as IncidentsService,
      { visibleForResources: vi.fn(async () => []) } as unknown as MaintenanceService,
      { available: vi.fn(async () => false) } as unknown as MailService,
      {} as AuditService,
      health as unknown as ResourceHealthService,
      {} as BillingService
    );

    const page = await service.publicPage("page-1");

    expect(page.id).toBe("page-1");
    expect(page.state).toBe("degraded");
    expect(page.components).toEqual([
      expect.objectContaining({ title: "Host", status: "critical" }),
    ]);
    expect(health.forResources).toHaveBeenCalledWith("team-1", ["resource-1"]);
  });

  it.each([
    { minutesAgo: 1, emails: 0 },
    { minutesAgo: 10, emails: 1 },
  ])(
    "resends a pending confirmation only after the cooldown ($minutesAgo minutes)",
    async ({ minutesAgo, emails }) => {
      const page = { id: "page-1", name: "Status", slug: "status", published: 1 };
      const pending = {
        id: "subscriber-1",
        verified_at: null,
        created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      };
      const database = {
        get: vi.fn(async (sql: string) =>
          sql.includes("FROM status_subscribers WHERE") ? pending : page
        ),
        run: vi.fn(async () => ({ changes: 1 })),
      };
      const mail = { available: vi.fn(async () => true), send: vi.fn(async () => undefined) };
      const service = new StatusPagesService(
        database as unknown as DatabaseService,
        {} as TeamAccessService,
        {} as IncidentsService,
        {} as MaintenanceService,
        mail as unknown as MailService,
        {} as AuditService,
        {} as ResourceHealthService,
        {} as BillingService
      );

      await expect(service.subscribe("page-1", { email: "Reader@example.com" })).resolves.toEqual({
        accepted: true,
      });

      expect(mail.send).toHaveBeenCalledTimes(emails);
      expect(database.run).toHaveBeenCalledTimes(emails);
    }
  );

  describe("plan limits", () => {
    const pageRow = {
      id: "page-2",
      team_id: "team-1",
      name: "Second",
      slug: "second",
      published: 1,
      show_uptime: 1,
      description: "",
      accent_color: null,
      website_url: null,
      show_logo: 0,
      has_logo: false,
      created_at: "2026-08-25T11:00:00.000Z",
      updated_at: "2026-08-25T11:00:00.000Z",
      subscriber_count: 0,
    };

    function service(database: object, billing = billingService()) {
      return new StatusPagesService(
        database as unknown as DatabaseService,
        { require: vi.fn(async () => ({ role: "owner" })) } as unknown as TeamAccessService,
        {} as IncidentsService,
        {} as MaintenanceService,
        {} as MailService,
        { record: vi.fn(async () => undefined) } as unknown as AuditService,
        {} as ResourceHealthService,
        billing
      );
    }

    it("shows Upgrade for a second status page on Free", async () => {
      const database = { get: vi.fn(async () => ({ count: 1 })), transaction: vi.fn() };

      await expect(
        service(database).create("user-1", "team-1", {
          title: "Second",
          slug: "second",
          resourceIds: ["00000000-0000-4000-8000-000000000001"],
        })
      ).rejects.toMatchObject({ status: 402 });
      expect(database.transaction).not.toHaveBeenCalled();
    });

    it("keeps an existing extra status page editable on Free", async () => {
      const database = {
        get: vi.fn(async () => pageRow),
        all: vi.fn(async () => [{ resource_id: "resource-1" }]),
        run: vi.fn(async () => ({ changes: 1 })),
        transaction: vi.fn(async (action: () => Promise<unknown>) => action()),
      };

      await service(database)
        .update("user-1", "team-1", "page-2", { title: "Renamed" })
        .catch(() => undefined);
      expect(database.run).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE status_pages"),
        "Renamed",
        "second",
        1,
        1,
        "",
        null,
        null,
        0,
        expect.any(String),
        "page-2",
        "team-1"
      );
    });

    it("requires Plus to add branding", async () => {
      const database = {
        get: vi.fn(async () => pageRow),
        all: vi.fn(async () => [{ resource_id: "resource-1" }]),
        run: vi.fn(async () => ({ changes: 1 })),
        transaction: vi.fn(async (action: () => Promise<unknown>) => action()),
      };

      await expect(
        service(database).update("user-1", "team-1", "page-2", { accentColor: "#ff7a90" })
      ).rejects.toMatchObject({ status: 402 });
      expect(database.transaction).not.toHaveBeenCalled();

      await service(database, billingService({ storage: memoryStorage(plusLicence()) }))
        .update("user-1", "team-1", "page-2", { accentColor: "#ff7a90" })
        .catch(() => undefined);
      expect(database.transaction).toHaveBeenCalledOnce();
    });
  });
});
