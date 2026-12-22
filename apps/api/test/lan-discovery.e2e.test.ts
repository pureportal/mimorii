import type { INestApplication } from "@nestjs/common";
import { browseLanServers, type LanServer } from "@pureportal/discovery";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DatabaseService } from "../src/database/database.service.js";
import { seedGlobalAdministrator } from "../src/database/seed/global-admin.js";
import { registerAccount, signIn, type SessionHeaders } from "./fixtures/accounts.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);
const SETTINGS = "/api/v1/lan-discovery-settings";

function watchLan() {
  const listeners = new Set<() => void>();
  const browser = browseLanServers(() => {
    for (const listener of listeners) listener();
  });
  return {
    until(predicate: (servers: LanServer[]) => boolean, timeoutMs = 10_000): Promise<LanServer[]> {
      return new Promise((resolve, reject) => {
        const check = () => {
          const servers = browser.servers();
          if (!predicate(servers)) return;
          clearTimeout(timer);
          listeners.delete(check);
          resolve(servers);
        };
        const timer = setTimeout(() => {
          listeners.delete(check);
          reject(new Error("The local network did not show the expected servers"));
        }, timeoutMs);
        listeners.add(check);
        check();
      });
    },
    stop: () => browser.stop(),
  };
}

const announcesMimorii = (servers: LanServer[]) =>
  servers.some((server) => server.app === "mimorii" && server.url === "http://localhost:4310/mcp");

describe.skipIf(!databaseConfigured)("LAN discovery", () => {
  let app: INestApplication;
  let member: SessionHeaders;
  let administrator: SessionHeaders;
  let administratorId: string;

  beforeAll(async () => {
    process.env.MIMORII_JWT_SECRET = "test-only-secret-with-at-least-thirty-two-characters";
    process.env.MIMORII_SCHEDULER_ENABLED = "false";
    process.env.MIMORII_RATE_LIMIT = "10000";
    process.env.PUBLIC_ORIGIN = "http://localhost:4310";
    const { createApplication } = await import("../src/bootstrap.js");
    app = await createApplication();
    await app.init();
    const suffix = randomUUID().slice(0, 8);
    member = (
      await registerAccount(app, { name: "Member", email: `lan-member-${suffix}@example.com` })
    ).session;
    const administratorEmail = `lan-admin-${suffix}@example.com`;
    const created = await registerAccount(app, {
      name: "Administrator",
      email: administratorEmail,
    });
    administratorId = created.user.id;
    await seedGlobalAdministrator(app.get(DatabaseService), administratorId, {
      NODE_ENV: "development",
    });
    administrator = (await signIn(app, administratorEmail)).session;
  }, 300_000);

  afterAll(async () => {
    if (app) await app.close();
  }, 60_000);

  it("is off by default and only global administrators reach it", async () => {
    const server = app.getHttpServer();
    await request(server).get(SETTINGS).expect(401);
    await request(server).put(SETTINGS).send({ enabled: true }).expect(401);
    await request(server).get(SETTINGS).set(member).expect(403);
    await request(server).put(SETTINGS).set(member).send({ enabled: true }).expect(403);
    const settings = await request(server).get(SETTINGS).set(administrator).expect(200);
    expect(settings.body).toEqual({ enabled: false });
  });

  it("announces the MCP endpoint over mDNS while it is on", async () => {
    const server = app.getHttpServer();
    const lan = watchLan();
    try {
      const enabled = await request(server)
        .put(SETTINGS)
        .set(administrator)
        .send({ enabled: true })
        .expect(200);
      expect(enabled.body).toEqual({ enabled: true });
      const servers = await lan.until(announcesMimorii);
      expect(servers.find((found) => found.app === "mimorii")).toMatchObject({
        name: "Mimorii",
        host: "localhost",
      });
      await request(server).get(SETTINGS).set(administrator).expect(200, { enabled: true });

      await request(server).put(SETTINGS).set(administrator).send({ enabled: false }).expect(200);
      await lan.until((current) => !announcesMimorii(current));
    } finally {
      lan.stop();
    }
    const audit = await app
      .get(DatabaseService)
      .all<{ metadata_json: string }>(
        "SELECT metadata_json FROM audit_events WHERE action = ? AND user_id = ? ORDER BY created_at",
        "global_admin.lan_discovery_updated",
        administratorId
      );
    expect(audit.map((event) => JSON.parse(event.metadata_json))).toEqual([
      { enabled: true },
      { enabled: false },
    ]);
  });
});
