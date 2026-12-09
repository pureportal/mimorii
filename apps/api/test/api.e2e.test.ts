import { generateSecret, verifyWebhook } from "@pureportal/webhooks";
import type { INestApplication } from "@nestjs/common";
import { notificationEvents, snakeCase, termsVersion } from "@mimorii/contracts";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { grantPlus } from "../src/billing/billing.fixtures.js";
import { hashPassword } from "../src/common/crypto.js";
import { DatabaseService } from "../src/database/database.service.js";
import { seedGlobalAdministrator } from "../src/database/seed/global-admin.js";
import { HeartbeatsService } from "../src/heartbeats/heartbeats.service.js";
import { NotificationsService } from "../src/notifications/notifications.service.js";
import {
  enrollAuthenticator,
  registerAccount,
  signIn,
  clientAddress,
} from "./fixtures/two-factor.js";

interface Registration {
  accessToken: string;
  expiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: { id: string; email: string; name: string };
  teams: Array<{ id: string; title: string; role: string }>;
}

function mcpRequest(method: string, parameters: Record<string, unknown>, name?: string) {
  return {
    body: {
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...parameters,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "e2e-client", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    },
    name,
  };
}

const seededUser = {
  email: "t4ggno@example.com",
  password: "password",
} as const;

const databaseConfigured = [
  "MIMORII_DB_HOST",
  "MIMORII_DB_PORT",
  "MIMORII_DB_NAME",
  "MIMORII_DB_USER",
  "MIMORII_DB_PASSWORD",
].every((name) => Boolean(process.env[name]));

describe.skipIf(!databaseConfigured)("Mimorii API", () => {
  let app: INestApplication;
  let fixtureServer: Server | undefined;
  let fixtureUrl: string;
  const webhookRequests: Array<{
    headers: Headers;
    body: string;
  }> = [];

  beforeAll(async () => {
    process.env.MIMORII_JWT_SECRET = "test-only-secret-with-at-least-thirty-two-characters";
    process.env.MIMORII_SCHEDULER_ENABLED = "false";
    process.env.MIMORII_ALLOW_PRIVATE_DIRECT_TARGETS = "true";
    process.env.MIMORII_RATE_LIMIT = "10000";
    process.env.MIMORII_PUBLIC_URL = "http://localhost:4310";
    grantPlus();
    const { createApplication } = await import("../src/bootstrap.js");
    app = await createApplication();
    await app.init();

    fixtureServer = createServer((incoming, response) => {
      if (incoming.method === "POST" && incoming.url === "/webhook") {
        const chunks: Buffer[] = [];
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
        incoming.on("end", () => {
          const headers = new Headers();
          for (const [name, value] of Object.entries(incoming.headers)) {
            if (typeof value === "string") headers.set(name, value);
          }
          webhookRequests.push({ headers, body: Buffer.concat(chunks).toString("utf8") });
          response.writeHead(204);
          response.end();
        });
        return;
      }
      if (incoming.url === "/json-health") {
        response.writeHead(200, {
          "content-type": "application/json",
          "x-fixture-state": "ready",
        });
        response.end(JSON.stringify({ service: { state: "ready" } }));
        return;
      }
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("mimorii fixture healthy");
    });
    await new Promise<void>((resolve) => fixtureServer!.listen(0, "127.0.0.1", resolve));
    fixtureUrl = `http://127.0.0.1:${(fixtureServer!.address() as AddressInfo).port}/health`;
  }, 60_000);

  afterAll(async () => {
    if (fixtureServer) {
      await new Promise<void>((resolve, reject) =>
        fixtureServer!.close((error) => (error ? reject(error) : resolve()))
      );
    }
    if (app) await app.close();
  }, 60_000);

  async function register(email: string, name = "Aiko Tanaka"): Promise<Registration> {
    return registerAccount(app, { name, email, password: "SecurePassword123" });
  }

  async function createAccessToken(
    authorization: string,
    name: string,
    scopes: string[]
  ): Promise<{ id: string; token: string }> {
    const created = await request(app.getHttpServer())
      .post("/api/v1/access-tokens")
      .set("authorization", authorization)
      .send({ name, scopes, expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString() })
      .expect(201);
    return created.body;
  }

  function callMcp(token: string, requestBody: ReturnType<typeof mcpRequest>) {
    const pending = request(app.getHttpServer())
      .post("/mcp")
      .set("host", "localhost:4310")
      .set("authorization", `Bearer ${token}`)
      .set("accept", "application/json, text/event-stream")
      .set("mcp-protocol-version", "2026-07-28")
      .set("mcp-method", requestBody.body.method);
    if (requestBody.name) pending.set("mcp-name", requestBody.name);
    return pending.send(requestBody.body);
  }

  it("publishes health and OpenAPI documents", async () => {
    const health = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(health.body).toMatchObject({ status: "ok", database: true, scheduler: false });

    const openapi = await request(app.getHttpServer()).get("/api/v1/openapi.json").expect(200);
    expect(openapi.body.info.title).toBe("Mimorii");
    expect(openapi.body.paths["/incidents"]).toBeDefined();
    expect(openapi.body.paths["/incidents/{incidentId}/notes"]).toBeDefined();
    await request(app.getHttpServer()).get("/api/docs").expect(200).expect("content-type", /html/);
  });

  it("creates the notification default only for newly created teams", async () => {
    const suffix = randomUUID().slice(0, 8);
    const account = await register(`notification-default-${suffix}@example.com`, "Rule owner");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const expectedDefault = {
      title: "Notify All Everywhere",
      events: notificationEvents.map(snakeCase),
      condition: { kind: "group", operator: "and", conditions: [] },
      allChannels: true,
      channelIds: [],
      channelNames: [],
      enabled: true,
    };

    const initialRules = await request(app.getHttpServer())
      .get("/api/v1/notification-policies")
      .query({ teamId })
      .set("authorization", authorization)
      .expect(200);
    expect(initialRules.body.items).toHaveLength(1);
    expect(initialRules.body.items[0]).toMatchObject(expectedDefault);

    const channel = await request(app.getHttpServer())
      .post("/api/v1/notification-channels")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Selected email",
        type: "email",
        emailRecipients: ["alerts@example.com"],
        enabled: true,
      })
      .expect(201);
    await expect(
      app.get(NotificationsService).enqueue(teamId, "incident.opened", {
        title: "Default routing check",
        message: "The default rule routes to a channel added after team creation.",
        dedupeKey: `default-routing:${suffix}`,
        occurredAt: new Date().toISOString(),
      })
    ).resolves.toHaveLength(1);
    const existingRule = await request(app.getHttpServer())
      .post("/api/v1/notification-policies")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Selected recoveries",
        events: ["incident_resolved"],
        condition: { kind: "group", operator: "and", conditions: [] },
        allChannels: false,
        channelIds: [channel.body.id],
        enabled: false,
      })
      .expect(201);

    const nextTeam = await request(app.getHttpServer())
      .post("/api/v1/teams")
      .set("authorization", authorization)
      .send({ title: "Second team" })
      .expect(201);
    const nextTeamRules = await request(app.getHttpServer())
      .get("/api/v1/notification-policies")
      .query({ teamId: nextTeam.body.id })
      .set("authorization", authorization)
      .expect(200);
    expect(nextTeamRules.body.items).toHaveLength(1);
    expect(nextTeamRules.body.items[0]).toMatchObject(expectedDefault);

    const originalRules = await request(app.getHttpServer())
      .get("/api/v1/notification-policies")
      .query({ teamId })
      .set("authorization", authorization)
      .expect(200);
    expect(originalRules.body.items).toHaveLength(2);
    expect(
      originalRules.body.items.find((rule: { id: string }) => rule.id === existingRule.body.id)
    ).toMatchObject({
      events: ["incident_resolved"],
      allChannels: false,
      channelIds: [channel.body.id],
      enabled: false,
    });
  });

  it("registers, signs in, updates a user, and accepts a team invitation", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("x-forwarded-for", clientAddress())
      .send({
        name: "Terms Required",
        email: "terms-required@example.com",
        password: "SecurePassword123",
      })
      .expect(422);

    const owner = await register(seededUser.email, "Owner");
    const termsAcceptance = await app.get(DatabaseService).get<{
      terms_version: string;
      terms_accepted_at: string;
    }>("SELECT terms_version, terms_accepted_at FROM users WHERE id = ?", owner.user.id);
    expect(termsAcceptance?.terms_version).toBe(termsVersion);
    expect(termsAcceptance?.terms_accepted_at).toBeTypeOf("string");
    await app
      .get(DatabaseService)
      .run(
        "UPDATE users SET password_hash = ? WHERE email = ?",
        await hashPassword(seededUser.password),
        seededUser.email
      );
    const ownerTeamId = owner.teams[0]!.id;
    const login = await signIn(app, seededUser.email, seededUser.password);
    expect(login.accessToken).toBeTypeOf("string");

    await request(app.getHttpServer())
      .patch("/api/v1/me")
      .set("authorization", `Bearer ${owner.accessToken}`)
      .send({ name: "Mimorii Owner" })
      .expect(200)
      .expect(({ body }) => expect(body.name).toBe("Mimorii Owner"));

    const invitation = await request(app.getHttpServer())
      .post(`/api/v1/teams/${ownerTeamId}/invitations`)
      .set("authorization", `Bearer ${owner.accessToken}`)
      .send({ email: "member@example.com", role: "member" })
      .expect(201);
    expect(invitation.body.token).toMatch(/^mim_invite_/);

    const member = await register("member@example.com", "Member");
    await request(app.getHttpServer())
      .post("/api/v1/team-invitations/accept")
      .set("authorization", `Bearer ${member.accessToken}`)
      .send({ token: invitation.body.token })
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ id: ownerTeamId, role: "member" }));

    expect(
      await app
        .get(DatabaseService)
        .get("SELECT id FROM team_invites WHERE id = ?", invitation.body.id)
    ).toBeUndefined();

    const members = await request(app.getHttpServer())
      .get(`/api/v1/teams/${ownerTeamId}/members`)
      .set("authorization", `Bearer ${owner.accessToken}`)
      .expect(200);
    expect(members.body.items).toHaveLength(2);
    expect(members.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ email: "member@example.com", role: "member" }),
      ])
    );
  });

  it("renews and revokes application sessions", async () => {
    const suffix = randomUUID().slice(0, 8);
    const account = await register(`session-renewal-${suffix}@example.com`, "Session User");
    expect(account).toMatchObject({
      accessToken: expect.any(String),
      expiresAt: expect.any(String),
      refreshToken: expect.stringMatching(/^mim_srt_/),
      refreshExpiresAt: expect.any(String),
    });
    expect(new Date(account.expiresAt).getTime() - Date.now()).toBeGreaterThan(59 * 60_000);
    expect(new Date(account.refreshExpiresAt).getTime() - Date.now()).toBeGreaterThan(
      29 * 86_400_000
    );

    const renewed = await request(app.getHttpServer())
      .post("/api/v1/sessions/refresh")
      .set("x-forwarded-for", clientAddress())
      .send({ refreshToken: account.refreshToken })
      .expect(200);
    expect(renewed.headers["cache-control"]).toContain("no-store");
    expect(renewed.body).toMatchObject({
      accessToken: expect.any(String),
      refreshToken: account.refreshToken,
      user: { id: account.user.id },
    });
    expect(renewed.body.accessToken).not.toBe(account.accessToken);

    await request(app.getHttpServer())
      .get("/api/v1/me")
      .set("authorization", `Bearer ${renewed.body.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/sessions/revoke")
      .set("x-forwarded-for", clientAddress())
      .send({ refreshToken: account.refreshToken })
      .expect(200);
    await request(app.getHttpServer())
      .post("/api/v1/sessions/refresh")
      .set("x-forwarded-for", clientAddress())
      .send({ refreshToken: account.refreshToken })
      .expect(401);
    await request(app.getHttpServer())
      .get("/api/v1/me")
      .set("authorization", `Bearer ${renewed.body.accessToken}`)
      .expect(401);
  });

  it("persists tour acknowledgements independently in the user profile", async () => {
    const suffix = randomUUID().slice(0, 8);
    const email = `tour-profile-${suffix}@example.com`;
    const account = await register(email, "Tour Profile");
    const authorization = `Bearer ${account.accessToken}`;

    expect(account.user).toMatchObject({ acknowledgedTourIds: [] });

    const overview = await request(app.getHttpServer())
      .post("/api/v1/tour-acknowledgements")
      .set("authorization", authorization)
      .send({ tourId: "overview" })
      .expect(200);
    expect(overview.body.acknowledgedTourIds).toEqual(["overview"]);

    await request(app.getHttpServer())
      .post("/api/v1/tour-acknowledgements")
      .set("authorization", authorization)
      .send({ tourId: "overview" })
      .expect(200)
      .expect(({ body }) => expect(body.acknowledgedTourIds).toEqual(["overview"]));

    await request(app.getHttpServer())
      .post("/api/v1/tour-acknowledgements")
      .set("authorization", authorization)
      .send({ tourId: "checks" })
      .expect(200)
      .expect(({ body }) => expect(body.acknowledgedTourIds).toEqual(["overview", "checks"]));

    await request(app.getHttpServer())
      .post("/api/v1/tour-acknowledgements")
      .set("authorization", authorization)
      .send({ tourId: "Invalid tour" })
      .expect(422);

    await request(app.getHttpServer())
      .get("/api/v1/me")
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.user.acknowledgedTourIds).toEqual(["overview", "checks"]));

    const signedInAgain = await signIn(app, email, "SecurePassword123");
    expect(signedInAgain.user.acknowledgedTourIds).toEqual(["overview", "checks"]);

    const stored = await app.get(DatabaseService).get<{ acknowledged_tour_ids: string }>(
      `SELECT acknowledged_tour_ids::TEXT AS acknowledged_tour_ids
       FROM users WHERE id = ?`,
      account.user.id
    );
    if (!stored) throw new Error("Tour profile was not persisted");
    const storedTourIds: unknown = JSON.parse(stored.acknowledged_tour_ids);
    expect(storedTourIds).toEqual(["overview", "checks"]);
  });

  it("allows client applications to save tour progress through CORS", async () => {
    const preflight = await request(app.getHttpServer())
      .options("/api/v1/tour-acknowledgements")
      .set("origin", "http://localhost:5180")
      .set("access-control-request-method", "POST")
      .set("access-control-request-headers", "authorization")
      .expect(204);

    expect(preflight.headers["access-control-allow-methods"]).toContain("POST");
  });

  it("runs direct checks and persists availability history", async () => {
    const account = await register("direct@example.com", "Direct Monitor");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Fixture", kind: "service", tags: ["test"] })
      .expect(201);
    expect(resource.body.imageUpdatedAt).toBeNull();

    const firstImageInput = await sharp({
      create: {
        width: 360,
        height: 180,
        channels: 4,
        background: { r: 80, g: 110, b: 210, alpha: 1 },
      },
    })
      .jpeg()
      .toBuffer();
    const firstImage = await request(app.getHttpServer())
      .post(`/api/v1/resources/${resource.body.id}/image`)
      .set("authorization", authorization)
      .attach("image", firstImageInput, { filename: "resource.jpg", contentType: "image/jpeg" })
      .expect(200);
    expect(firstImage.body.imageUpdatedAt).toBeTypeOf("string");

    const firstStoredImage = await app.get(DatabaseService).get<{
      image_data: Buffer;
      updated_at: string;
    }>("SELECT image_data, updated_at FROM resource_images WHERE resource_id = ?", resource.body.id);
    expect(new Date(firstStoredImage!.updated_at).toISOString()).toBe(
      firstImage.body.imageUpdatedAt
    );
    expect(await sharp(firstStoredImage!.image_data).metadata()).toMatchObject({
      format: "png",
      width: 128,
      height: 128,
    });

    const servedImage = await request(app.getHttpServer())
      .get(`/api/v1/resources/${resource.body.id}/image`)
      .set("authorization", authorization)
      .expect("content-type", /image\/png/)
      .expect(200);
    expect(servedImage.body).toEqual(firstStoredImage!.image_data);

    const replacementInput = await sharp({
      create: {
        width: 160,
        height: 320,
        channels: 4,
        background: { r: 230, g: 90, b: 115, alpha: 1 },
      },
    })
      .webp()
      .toBuffer();
    const replacement = await request(app.getHttpServer())
      .post(`/api/v1/resources/${resource.body.id}/image`)
      .set("authorization", authorization)
      .attach("image", replacementInput, {
        filename: "replacement.webp",
        contentType: "image/webp",
      })
      .expect(200);
    expect(replacement.body.imageUpdatedAt).not.toBe(firstImage.body.imageUpdatedAt);
    const replacementStoredImage = await app
      .get(DatabaseService)
      .get<{ image_data: Buffer }>(
        "SELECT image_data FROM resource_images WHERE resource_id = ?",
        resource.body.id
      );
    expect(replacementStoredImage!.image_data).not.toEqual(firstStoredImage!.image_data);

    await request(app.getHttpServer())
      .get(`/api/v1/resources/${resource.body.id}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.imageUpdatedAt).toBe(replacement.body.imageUpdatedAt));
    const check = await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "Fixture HTTP",
        type: "http",
        config: {
          target: { url: fixtureUrl, method: "GET" },
          expectedStatuses: [200],
          responseContains: "healthy",
          followRedirects: true,
          validateTls: true,
        },
        execution: { kind: "direct" },
        intervalSeconds: 60,
        timeoutMs: 3_000,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/resources/${resource.body.id}/refresh-favicon`)
      .set("authorization", authorization)
      .expect(503)
      .expect(({ body }) => expect(body.detail).toBe("Favicon could not be retrieved"));

    const run = await request(app.getHttpServer())
      .post(`/api/v1/checks/${check.body.id}/run`)
      .set("authorization", authorization)
      .expect(200);
    expect(run.body).toMatchObject({ queued: false, result: { status: "up", statusCode: 200 } });

    const history = await request(app.getHttpServer())
      .get(`/api/v1/checks/${check.body.id}/history`)
      .set("authorization", authorization)
      .expect(200);
    expect(history.body.items).toEqual([
      expect.objectContaining({ status: "up", statusCode: 200 }),
    ]);

    const checks = await request(app.getHttpServer())
      .get(`/api/v1/checks?teamId=${teamId}&responseFormat=detailed`)
      .set("authorization", authorization)
      .expect(200);
    expect(checks.body.items).toEqual([
      expect.objectContaining({
        id: check.body.id,
        latestMetrics: expect.objectContaining({ responseBytes: expect.any(Number) }),
      }),
    ]);

    const overview = await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/overview`)
      .set("authorization", authorization)
      .expect(200);
    expect(overview.body).toMatchObject({ resources: 1, checks: 1, passing: 1, uptime24h: 100 });

    const privateWebhook = await request(app.getHttpServer())
      .post("/api/v1/notification-channels")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Private webhook",
        type: "webhook",
        webhookUrl: new URL("/webhook", fixtureUrl).toString(),
        enabled: true,
      })
      .expect(201);

    process.env.MIMORII_ALLOW_PRIVATE_DIRECT_TARGETS = "false";
    await request(app.getHttpServer())
      .post("/api/v1/notification-channels")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Metadata webhook",
        type: "webhook",
        webhookUrl: "http://169.254.169.254/latest/meta-data/",
        enabled: true,
      })
      .expect(422);
    await request(app.getHttpServer())
      .post(`/api/v1/notification-channels/${privateWebhook.body.id}/test`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          status: "failed",
          error: "Target cannot use a private or reserved network",
        })
      );
    const unsafeResource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Private direct", kind: "service" })
      .expect(201);
    await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: unsafeResource.body.id,
        title: "Unsafe port",
        type: "tcp",
        config: { target: { host: "127.0.0.1", port: 22 } },
        execution: { kind: "direct" },
      })
      .expect(422);
    process.env.MIMORII_ALLOW_PRIVATE_DIRECT_TARGETS = "true";
  });

  it("evaluates HTTP headers and JSON assertions", async () => {
    const account = await register("assertions@example.com", "Assertions");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const url = new URL("/json-health", fixtureUrl).toString();
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "JSON fixture", kind: "service" })
      .expect(201);
    const check = await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "JSON health",
        type: "http",
        config: {
          target: { url, method: "GET" },
          expectedStatuses: [200],
          expectedHeaders: {
            "content-type": "application/json",
            "x-fixture-state": "ready",
          },
          jsonAssertions: {
            kind: "group",
            operator: "and",
            conditions: [
              {
                kind: "assertion",
                name: "Service state",
                pointer: "/service/state",
                operator: "equals",
                expectedValue: "ready",
              },
            ],
          },
          latencyWarningMs: 30_000,
          followRedirects: false,
          validateTls: true,
        },
        execution: { kind: "direct" },
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/checks/${check.body.id}/run`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.result.status).toBe("up"));
  });

  it("collects PostgreSQL statistics and evaluates a read-only assertion", async () => {
    const account = await register("database-check@example.com", "Database Check");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Mimorii database", kind: "service" })
      .expect(201);
    const check = await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "PostgreSQL health",
        type: "database",
        config: {
          target: {
            engine: "postgresql",
            host: process.env.MIMORII_DB_HOST,
            port: Number(process.env.MIMORII_DB_PORT),
            database: process.env.MIMORII_DB_NAME,
            username: process.env.MIMORII_DB_USER,
            tls: false,
          },
          connectionWarningPercent: 100,
          query: { statement: "SELECT 1 AS value", expectedValue: 1 },
        },
        secret: process.env.MIMORII_DB_PASSWORD,
        execution: { kind: "direct" },
      })
      .expect(201);
    expect(check.body).toMatchObject({
      type: "database",
      secretConfigured: true,
      execution: { kind: "direct" },
    });
    expect(check.body).not.toHaveProperty("secret");
    expect(check.body).not.toHaveProperty("encryptedSecret");

    await request(app.getHttpServer())
      .post(`/api/v1/checks/${check.body.id}/run`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.result).toMatchObject({
          status: "up",
          metrics: {
            engine: "postgresql",
            version: expect.any(String),
            connections: expect.any(Number),
            maxConnections: expect.any(Number),
            connectionUtilizationPercent: expect.any(Number),
            databaseSizeBytes: expect.any(Number),
            transactionsCommitted: expect.any(Number),
            transactionsRolledBack: expect.any(Number),
            deadlocks: expect.any(Number),
            slowQueries: expect.any(Number),
            replicationLagSeconds: expect.any(Number),
          },
        })
      );
  });

  it("queues relay checks, ingests agent metrics, and tracks incidents", async () => {
    const account = await register("agent@example.com", "Agent Monitor");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const createdAgent = await request(app.getHttpServer())
      .post("/api/v1/agents")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Private network",
        kind: "desktop",
        platform: "linux",
        collectionIntervalSeconds: 45,
      })
      .expect(201);
    expect(createdAgent.body.agent.kind).toBe("desktop");
    expect(createdAgent.body.agent.collectionIntervalSeconds).toBe(45);
    await request(app.getHttpServer())
      .get(
        `/api/v1/checks?teamId=${teamId}&responseFormat=detailed&resourceId=${createdAgent.body.agent.resourceId}`
      )
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toHaveLength(2);
        expect(body.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              title: "Host health",
              type: "host",
            }),
            expect.objectContaining({
              title: "Disk usage",
              type: "disk",
              config: { mount: "/", warningPercent: 85, criticalPercent: 95 },
            }),
          ])
        );
      });
    await request(app.getHttpServer())
      .patch(`/api/v1/agents/${createdAgent.body.agent.id}`)
      .set("authorization", authorization)
      .send({ title: "Production network", collectionIntervalSeconds: 60 })
      .expect(200)
      .expect(({ body }) => {
        expect(body.title).toBe("Production network");
        expect(body.collectionIntervalSeconds).toBe(60);
      });
    const agentAuthorization = `Bearer ${createdAgent.body.enrollmentKey}`;
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Internal database",
        kind: "service",
      })
      .expect(201);
    const check = await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "PostgreSQL",
        type: "tcp",
        config: { target: { host: "database.internal", port: 5432 } },
        execution: { kind: "agent", agentId: createdAgent.body.agent.id },
        failureThreshold: 2,
      })
      .expect(201);

    const submitResult = async (status: "up" | "down") => {
      await request(app.getHttpServer())
        .post(`/api/v1/checks/${check.body.id}/run`)
        .set("authorization", authorization)
        .expect(200);
      const taskResponse = await request(app.getHttpServer())
        .get("/api/agent/tasks")
        .set("authorization", agentAuthorization)
        .expect(200);
      expect(taskResponse.body.collectionIntervalSeconds).toBe(60);
      expect(taskResponse.body.tasks).toHaveLength(1);
      const timestamp = new Date().toISOString();
      const previousTimestamp = new Date(Date.now() - 15_000).toISOString();
      const snapshot = {
        hostname: "db-01",
        platform: "linux",
        version: "0.1.0",
        uptimeSeconds: 7200,
        cpuPercent: 24.5,
        loadAverage: 0.7,
        memoryUsedBytes: 4_000_000,
        memoryTotalBytes: 8_000_000,
        swapUsedBytes: 500_000,
        swapTotalBytes: 2_000_000,
        processCount: 42,
        networkReceivedBytes: 10_000_000,
        networkTransmittedBytes: 5_000_000,
        disks: [{ mount: "/", usedBytes: 20_000_000, totalBytes: 100_000_000 }],
        technologies: [{ name: "postgres", category: "database", version: "16" }],
        containerRuntime: null,
      };
      await request(app.getHttpServer())
        .post("/api/agent/heartbeat")
        .set("authorization", agentAuthorization)
        .send({
          agentVersion: "2.1.0",
          snapshots: [
            {
              ...snapshot,
              snapshotId: randomUUID(),
              cpuPercent: 20,
              observedAt: previousTimestamp,
            },
            { ...snapshot, snapshotId: randomUUID(), observedAt: timestamp },
          ],
          results: [
            {
              taskId: taskResponse.body.tasks[0].id,
              status,
              latencyMs: status === "up" ? 12 : null,
              statusCode: null,
              message: status === "down" ? "Connection failed" : null,
              metrics: { port: 5432 },
              checkedAt: timestamp,
            },
          ],
          capabilities: ["http", "tcp", "dns", "host"],
        })
        .expect(200)
        .expect(({ body }) => {
          expect(body.acceptedSnapshots).toBe(2);
          expect(body.acceptedResults).toBe(1);
        });
    };

    await submitResult("up");
    await submitResult("down");
    await submitResult("down");

    const downOverview = await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/overview`)
      .set("authorization", authorization)
      .expect(200);
    expect(downOverview.body).toMatchObject({ down: 1, openIncidents: 1 });

    await submitResult("up");
    const recoveredOverview = await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/overview`)
      .set("authorization", authorization)
      .expect(200);
    expect(recoveredOverview.body).toMatchObject({ passing: 1, openIncidents: 0 });
    expect(recoveredOverview.body).not.toHaveProperty("incidents");
    const recoveredIncidents = await request(app.getHttpServer())
      .get(`/api/v1/incidents?teamId=${teamId}&limit=1&cursor=`)
      .set("authorization", authorization)
      .expect(200);
    expect(recoveredIncidents.body.items[0]).toMatchObject({ status: "resolved" });

    const snapshots = await request(app.getHttpServer())
      .get(`/api/v1/agents/${createdAgent.body.agent.id}/snapshots?limit=100`)
      .set("authorization", authorization)
      .expect(200);
    expect(snapshots.body.items).toHaveLength(8);
    expect(snapshots.body.items[0]).toMatchObject({ hostname: "db-01", cpuPercent: 24.5 });
    expect(
      snapshots.body.items.some((snapshot: { cpuPercent: number }) => snapshot.cpuPercent === 20)
    ).toBe(true);
  });

  it("replaces a revoked host agent without duplicating or blocking its resource", async () => {
    const account = await register(
      `agent-replacement-${randomUUID()}@example.com`,
      "Agent Replacement"
    );
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const original = await request(app.getHttpServer())
      .post("/api/v1/agents")
      .set("authorization", authorization)
      .send({ teamId, title: "Homeserver", kind: "desktop", platform: "linux" })
      .expect(201);
    const externalResource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "SABnzbd", kind: "service" })
      .expect(201);
    const externalCheck = await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: externalResource.body.id,
        title: "SABnzbd TCP",
        type: "tcp",
        config: { target: { host: "sabnzbd.internal", port: 8080 } },
        execution: { kind: "agent", agentId: original.body.agent.id },
      })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/agents/${original.body.agent.id}`)
      .set("authorization", authorization)
      .expect(204);
    await request(app.getHttpServer())
      .get("/api/agent/enrollment")
      .set("authorization", `Bearer ${original.body.enrollmentKey}`)
      .expect(401);
    await request(app.getHttpServer())
      .get(`/api/v1/agents?teamId=${teamId}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.items).toEqual([]));
    const orphanedResource = await request(app.getHttpServer())
      .get(`/api/v1/resources/${original.body.agent.resourceId}`)
      .set("authorization", authorization)
      .expect(200);
    expect(orphanedResource.body).toMatchObject({ title: "Homeserver", agent: null });
    const suspendedChecks = await request(app.getHttpServer())
      .get(
        `/api/v1/checks?teamId=${teamId}&responseFormat=detailed&resourceId=${original.body.agent.resourceId}`
      )
      .set("authorization", authorization)
      .expect(200);
    expect(suspendedChecks.body.items).toHaveLength(2);
    expect(suspendedChecks.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: "pending",
          nextCheckAt: null,
          execution: { kind: "agent", agentId: original.body.agent.id },
        }),
      ])
    );

    const replacement = await request(app.getHttpServer())
      .post("/api/v1/agents")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: original.body.agent.resourceId,
        kind: "desktop",
        platform: "linux",
      })
      .expect(201);
    expect(replacement.body.agent.id).not.toBe(original.body.agent.id);
    expect(replacement.body.agent.resourceId).toBe(original.body.agent.resourceId);
    expect(replacement.body.agent.title).toBe("Homeserver");
    await request(app.getHttpServer())
      .get("/api/agent/enrollment")
      .set("authorization", `Bearer ${replacement.body.enrollmentKey}`)
      .expect(200)
      .expect(({ body }) => expect(body.agentId).toBe(replacement.body.agent.id));

    const resources = await request(app.getHttpServer())
      .get(`/api/v1/resources?teamId=${teamId}&responseFormat=detailed`)
      .set("authorization", authorization)
      .expect(200);
    expect(
      resources.body.items.filter((resource: { title: string }) => resource.title === "Homeserver")
    ).toEqual([
      expect.objectContaining({
        id: original.body.agent.resourceId,
        agent: expect.objectContaining({ id: replacement.body.agent.id }),
      }),
    ]);
    const replacementChecks = await request(app.getHttpServer())
      .get(
        `/api/v1/checks?teamId=${teamId}&responseFormat=detailed&resourceId=${original.body.agent.resourceId}`
      )
      .set("authorization", authorization)
      .expect(200);
    expect(replacementChecks.body.items).toHaveLength(2);
    expect(replacementChecks.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: "pending",
          nextCheckAt: expect.any(String),
          execution: { kind: "agent", agentId: replacement.body.agent.id },
        }),
      ])
    );
    await request(app.getHttpServer())
      .get(`/api/v1/checks/${externalCheck.body.id}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.execution).toEqual({ kind: "agent", agentId: replacement.body.agent.id })
      );
  });

  it("registers a check-only agent without exposing host telemetry", async () => {
    const account = await register("check-runner@example.com", "Check Runner");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const createdAgent = await request(app.getHttpServer())
      .post("/api/v1/agents")
      .set("authorization", authorization)
      .send({ teamId, title: "Container probe", kind: "desktop", platform: "windows" })
      .expect(201);
    const agentAuthorization = `Bearer ${createdAgent.body.enrollmentKey}`;

    const generatedChecks = await request(app.getHttpServer())
      .get(
        `/api/v1/checks?teamId=${teamId}&responseFormat=detailed&resourceId=${createdAgent.body.agent.resourceId}`
      )
      .set("authorization", authorization)
      .expect(200);
    expect(generatedChecks.body.items).toHaveLength(2);
    const hostCheck = generatedChecks.body.items.find(
      (check: { type: string }) => check.type === "host"
    );
    const diskCheck = generatedChecks.body.items.find(
      (check: { type: string }) => check.type === "disk"
    );
    expect(hostCheck).toMatchObject({
      title: "Host health",
      type: "host",
      config: {
        cpuWarningPercent: 90,
        cpuCriticalPercent: 98,
        memoryWarningPercent: 90,
        memoryCriticalPercent: 98,
        swapWarningPercent: 90,
        swapCriticalPercent: 98,
      },
    });
    expect(hostCheck.config).not.toHaveProperty("loadWarning");
    expect(diskCheck).toMatchObject({
      title: "Disk usage",
      type: "disk",
      config: { mount: "C:", warningPercent: 85, criticalPercent: 95 },
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/checks/${hostCheck.id}`)
      .set("authorization", authorization)
      .send({
        config: {
          ...hostCheck.config,
          cpuWarningPercent: 75,
        },
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.config.cpuWarningPercent).toBe(75);
      });
    await request(app.getHttpServer())
      .patch(`/api/v1/checks/${diskCheck.id}`)
      .set("authorization", authorization)
      .send({ config: { mount: "D:", warningPercent: 80, criticalPercent: 92 } })
      .expect(200)
      .expect(({ body }) => {
        expect(body.config).toEqual({ mount: "D:", warningPercent: 80, criticalPercent: 92 });
      });
    for (const check of [hostCheck, diskCheck]) {
      await request(app.getHttpServer())
        .delete(`/api/v1/checks/${check.id}`)
        .set("authorization", authorization)
        .expect(204);
    }
    await request(app.getHttpServer())
      .get("/api/agent/tasks")
      .set("authorization", agentAuthorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.collectHostTelemetry).toBe(false);
        expect(body.tasks).toEqual([]);
      });

    await request(app.getHttpServer())
      .post("/api/agent/heartbeat")
      .set("authorization", agentAuthorization)
      .send({
        agentVersion: "2.1.0",
        snapshots: [],
        results: [],
        capabilities: ["http", "tcp", "dns"],
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.acceptedSnapshots).toBe(0);
        expect(body.acceptedResults).toBe(0);
      });

    const agents = await request(app.getHttpServer())
      .get(`/api/v1/agents?teamId=${teamId}&responseFormat=detailed`)
      .set("authorization", authorization)
      .expect(200);
    expect(agents.body.items[0]).toMatchObject({
      platform: "windows",
      version: "2.1.0",
      capabilities: ["http", "tcp", "dns"],
    });
    await request(app.getHttpServer())
      .get(`/api/v1/agents/${createdAgent.body.agent.id}/snapshots`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.items).toEqual([]));

    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Container network target",
        kind: "service",
      })
      .expect(201);
    const checkDefinitions = [
      ["HTTP", "http", { target: { url: "https://example.com/health", method: "GET" } }],
      ["TCP", "tcp", { target: { host: "database.internal", port: 5432 } }],
      ["DNS", "dns", { target: { hostname: "service.internal" }, recordType: "A" }],
    ] as const;
    const createdChecks = await Promise.all(
      checkDefinitions.map(async ([title, type, config]) => {
        const response = await request(app.getHttpServer())
          .post("/api/v1/checks")
          .set("authorization", authorization)
          .send({
            teamId,
            resourceId: resource.body.id,
            title,
            type,
            config,
            execution: { kind: "agent", agentId: createdAgent.body.agent.id },
          })
          .expect(201);
        const id = response.body.id;
        if (typeof id !== "string") throw new Error("Created check ID is missing");
        return { id, type };
      })
    );
    const tcpCheck = createdChecks.find((check) => check.type === "tcp");
    if (!tcpCheck) throw new Error("TCP check was not created");
    await request(app.getHttpServer())
      .post(`/api/v1/checks/${tcpCheck.id}/run`)
      .set("authorization", authorization)
      .expect(200);
    const taskResponse = await request(app.getHttpServer())
      .get("/api/agent/tasks")
      .set("authorization", agentAuthorization)
      .expect(200);
    expect(taskResponse.body.tasks).toHaveLength(1);
    await request(app.getHttpServer())
      .post("/api/agent/heartbeat")
      .set("authorization", agentAuthorization)
      .send({
        agentVersion: "2.1.0",
        snapshots: [],
        results: [
          {
            taskId: taskResponse.body.tasks[0].id,
            status: "up",
            latencyMs: 3.2,
            statusCode: null,
            message: null,
            metrics: { port: 5432 },
            checkedAt: new Date().toISOString(),
          },
        ],
        capabilities: ["http", "tcp", "dns"],
      })
      .expect(200)
      .expect(({ body }) => expect(body.acceptedResults).toBe(1));
    await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "Host",
        type: "host",
        config: {
          cpuWarningPercent: 80,
          cpuCriticalPercent: 90,
          memoryWarningPercent: 80,
          memoryCriticalPercent: 90,
          loadWarning: 4,
          loadCritical: 8,
          swapWarningPercent: 80,
          swapCriticalPercent: 90,
        },
        execution: { kind: "agent", agentId: createdAgent.body.agent.id },
      })
      .expect(422);

    await request(app.getHttpServer())
      .post("/api/agent/heartbeat")
      .set("authorization", agentAuthorization)
      .send({
        agentVersion: "2.1.0",
        snapshots: [],
        results: [],
        capabilities: ["http", "tcp", "dns", "host"],
      })
      .expect(200);
  });

  it("ingests typed mobile status without assigning active checks", async () => {
    const account = await register("mobile-agent@example.com", "Mobile Agent");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const createdAgent = await request(app.getHttpServer())
      .post("/api/v1/agents")
      .set("authorization", authorization)
      .send({ teamId, title: "Field phone", kind: "mobile", collectionIntervalSeconds: 900 })
      .expect(201);
    expect(createdAgent.body.agent).toMatchObject({
      kind: "mobile",
      capabilities: ["device_status"],
      collectionIntervalSeconds: 900,
    });
    await request(app.getHttpServer())
      .get(`/api/v1/resources/${createdAgent.body.agent.resourceId}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          id: createdAgent.body.agent.resourceId,
          title: "Field phone",
          kind: "device",
          agent: { id: createdAgent.body.agent.id, kind: "mobile" },
        })
      );

    const agentAuthorization = `Bearer ${createdAgent.body.enrollmentKey}`;
    await request(app.getHttpServer())
      .get("/api/agent/enrollment")
      .set("authorization", agentAuthorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toEqual({
          agentId: createdAgent.body.agent.id,
          resourceId: createdAgent.body.agent.resourceId,
          resourceName: "Field phone",
          kind: "mobile",
          collectionIntervalSeconds: 900,
        })
      );
    const observedAt = new Date().toISOString();
    const status = {
      agentId: createdAgent.body.agent.id,
      submissionId: randomUUID(),
      schemaVersion: 1,
      observedAt,
      device: {
        manufacturer: "Google",
        model: "Pixel",
        androidRelease: "16",
        apiLevel: 36,
        securityPatch: "2026-08-05",
      },
      agent: { appVersion: "0.1.0", buildNumber: 1 },
      uptimeSeconds: 7_200,
      battery: {
        percent: 72,
        charging: false,
        powerSource: "none",
        health: "good",
        temperatureCelsius: 31.2,
      },
      memory: { totalBytes: 8_000_000_000, availableBytes: 3_000_000_000, lowMemory: false },
      storage: { totalBytes: 128_000_000_000, availableBytes: 64_000_000_000 },
      connectivity: {
        connected: true,
        internetValidated: true,
        metered: false,
        roaming: false,
        vpn: false,
        transport: "wifi",
      },
      power: { batterySaver: false, deviceIdle: false, backgroundRestricted: false },
      thermalStatus: "none",
    };

    const accepted = await request(app.getHttpServer())
      .post("/api/agent/device-status")
      .set("authorization", agentAuthorization)
      .send(status)
      .expect(200)
      .expect(({ body }) => expect(body.collectionIntervalSeconds).toBe(900));

    await request(app.getHttpServer())
      .post("/api/agent/device-status")
      .set("authorization", agentAuthorization)
      .send({ ...status, agentId: randomUUID(), submissionId: randomUUID() })
      .expect(403);

    await request(app.getHttpServer())
      .post("/api/agent/device-status")
      .set("authorization", agentAuthorization)
      .send(status)
      .expect(200)
      .expect(({ body }) => expect(body.acceptedAt).toBe(accepted.body.acceptedAt));

    const storedSubmission = await app
      .get(DatabaseService)
      .get<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM mobile_device_statuses WHERE id = ?",
        status.submissionId
      );
    expect(storedSubmission?.count).toBe(1);

    const clockCorrectedStatus = {
      ...status,
      submissionId: randomUUID(),
      observedAt: new Date(Date.now() - 60_000).toISOString(),
      battery: { ...status.battery, percent: 68 },
    };
    await request(app.getHttpServer())
      .post("/api/agent/device-status")
      .set("authorization", agentAuthorization)
      .send(clockCorrectedStatus)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/agents/${createdAgent.body.agent.id}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.deviceStatus).toMatchObject({
          observedAt: clockCorrectedStatus.observedAt,
          device: { model: "Pixel" },
          battery: { percent: 68 },
        })
      );

    await request(app.getHttpServer())
      .get(`/api/v1/agents?teamId=${teamId}&responseFormat=detailed`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.items[0]).toMatchObject({
          kind: "mobile",
          status: "online",
          platform: "Android 16",
          deviceStatus: { battery: { percent: 68 } },
        })
      );

    await request(app.getHttpServer())
      .get(`/api/v1/resources/${createdAgent.body.agent.resourceId}/alerts`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.items.map((rule: { metric: string }) => rule.metric).toSorted()).toEqual([
          "battery_percent",
          "battery_temperature_celsius",
          "storage_percent",
        ])
      );

    const alert = await request(app.getHttpServer())
      .post("/api/v1/resource-alerts")
      .set("authorization", authorization)
      .send({
        resourceId: createdAgent.body.agent.resourceId,
        title: "Battery below 70%",
        metric: "battery_percent",
        operator: "less_than",
        threshold: 70,
        recoveryThreshold: 75,
        requiredSamples: 1,
      })
      .expect(201);
    expect(alert.body).toMatchObject({ active: false, enabled: true, threshold: 70 });

    const lowBatteryStatus = {
      ...status,
      submissionId: randomUUID(),
      observedAt: new Date().toISOString(),
      battery: { ...status.battery, percent: 68 },
    };
    await request(app.getHttpServer())
      .post("/api/agent/device-status")
      .set("authorization", agentAuthorization)
      .send(lowBatteryStatus)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/resources/${createdAgent.body.agent.resourceId}/alerts`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        const active = body.items.filter((rule: { active: boolean }) => rule.active);
        expect(active).toEqual([expect.objectContaining({ id: alert.body.id })]);
        expect(new Date(active[0].lastEvaluatedAt).toISOString()).toBe(lowBatteryStatus.observedAt);
        expect(new Date(active[0].triggeredAt).toISOString()).toBe(lowBatteryStatus.observedAt);
      });

    await request(app.getHttpServer())
      .get(`/api/v1/resources/${createdAgent.body.agent.resourceId}/metrics`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        const battery = body.series.find(
          (series: { metric: string }) => series.metric === "battery_percent"
        );
        const normalizedPoints = battery.points.map(
          (point: { observedAt: string; value: number }) => ({
            ...point,
            observedAt: new Date(point.observedAt).toISOString(),
          })
        );
        expect(normalizedPoints).toEqual(
          expect.arrayContaining([
            { value: 72, observedAt },
            { value: 68, observedAt: lowBatteryStatus.observedAt },
          ])
        );
      });

    const recoveredStatus = {
      ...status,
      submissionId: randomUUID(),
      observedAt: new Date().toISOString(),
      battery: { ...status.battery, percent: 76 },
    };
    await request(app.getHttpServer())
      .post("/api/agent/device-status")
      .set("authorization", agentAuthorization)
      .send(recoveredStatus)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/resources/${createdAgent.body.agent.resourceId}/alerts`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        const rule = body.items.find((candidate: { id: string }) => candidate.id === alert.body.id);
        expect(rule).toMatchObject({ active: false, triggeredAt: null });
        expect(new Date(rule.lastEvaluatedAt).toISOString()).toBe(recoveredStatus.observedAt);
      });

    const mobileTarget = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Mobile-routed resource",
        kind: "service",
      })
      .expect(201);
    await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: mobileTarget.body.id,
        title: "Mobile relay",
        type: "http",
        config: {
          target: { url: "https://example.com/", method: "GET" },
          expectedStatuses: [200],
          followRedirects: false,
          validateTls: true,
        },
        execution: { kind: "agent", agentId: createdAgent.body.agent.id },
      })
      .expect(422);

    await request(app.getHttpServer())
      .get("/api/agent/tasks")
      .set("authorization", agentAuthorization)
      .expect(403);
  });

  it("manages incidents, maintenance, status pages, objectives, and analytics", async () => {
    const account = await register("operations@example.com", "Operations");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Public API", kind: "service" })
      .expect(201);
    const check = await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "API health",
        type: "http",
        config: {
          target: { url: fixtureUrl, method: "GET" },
          expectedStatuses: [200],
          followRedirects: true,
          validateTls: true,
        },
        execution: { kind: "direct" },
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/checks/${check.body.id}/run`)
      .set("authorization", authorization)
      .expect(200);

    const incident = await request(app.getHttpServer())
      .post("/api/v1/incidents")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Elevated API errors",
        impact: "minor",
        resourceIds: [resource.body.id],
        message: "The team is investigating.",
      })
      .expect(201);
    expect(incident.body).toMatchObject({ acknowledgedAt: null, acknowledgedByName: null });
    await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incident.body.id}/acknowledge`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe("investigating");
        expect(body.acknowledgedAt).toEqual(expect.any(String));
        expect(body.acknowledgedByName).toEqual(expect.any(String));
      });
    await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incident.body.id}/acknowledge`)
      .set("authorization", authorization)
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incident.body.id}/updates`)
      .set("authorization", authorization)
      .send({ status: "monitoring", message: "" })
      .expect(201)
      .expect(({ body }) => {
        expect(body.status).toBe("monitoring");
        expect(body.updates[0]).toMatchObject({ status: "monitoring", message: "" });
      });
    await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incident.body.id}/updates`)
      .set("authorization", authorization)
      .send({ status: "resolved", message: "Error rates returned to normal." })
      .expect(201)
      .expect(({ body }) => {
        expect(body.status).toBe("resolved");
        expect(body.updates[0]).toMatchObject({
          status: "resolved",
          message: "Error rates returned to normal.",
        });
      });
    await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incident.body.id}/notes`)
      .set("authorization", authorization)
      .send({ body: "Rolled back the deploy." })
      .expect(201)
      .expect("location", `/api/v1/incidents/${incident.body.id}`)
      .expect(({ body }) => {
        expect(body.notes[0]).toMatchObject({ body: "Rolled back the deploy." });
        expect(body.notes[0].authorName).toEqual(expect.any(String));
      });
    await request(app.getHttpServer())
      .get(`/api/v1/incidents/${incident.body.id}`)
      .set(
        "authorization",
        `Bearer ${(await register(`outsider-${randomUUID()}@example.com`)).accessToken}`
      )
      .expect(404);

    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 60 * 60_000).toISOString();
    const maintenance = await request(app.getHttpServer())
      .post("/api/v1/maintenance-windows")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Database upgrade",
        startsAt,
        endsAt,
        recurrence: "none",
        resourceIds: [resource.body.id],
        suppressNotifications: true,
      })
      .expect(201);
    expect(maintenance.body.status).toBe("active");
    await request(app.getHttpServer())
      .patch(`/api/v1/maintenance-windows/${maintenance.body.id}`)
      .set("authorization", authorization)
      .send({ title: "Database upgrade and vacuum" })
      .expect(200)
      .expect(({ body }) => expect(body.title).toBe("Database upgrade and vacuum"));
    await request(app.getHttpServer())
      .get(`/api/v1/maintenance-windows?teamId=${teamId}&limit=1`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual([expect.objectContaining({ id: maintenance.body.id })]);
      });

    const statusPage = await request(app.getHttpServer())
      .post("/api/v1/status-pages")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Mimorii status",
        slug: `mimorii-${Date.now()}`,
        resourceIds: [resource.body.id],
        published: true,
        showUptime: true,
      })
      .expect(201);
    await request(app.getHttpServer())
      .get(`/api/v1/public-status-pages/${statusPage.body.id}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.state).toBe("maintenance");
        expect(body.components[0]).toMatchObject({ title: "Public API", status: "maintenance" });
      });
    await request(app.getHttpServer())
      .post(`/api/v1/maintenance-windows/${maintenance.body.id}/cancel`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe("cancelled"));
    await request(app.getHttpServer())
      .delete(`/api/v1/maintenance-windows/${maintenance.body.id}`)
      .set("authorization", authorization)
      .expect(204);
    await request(app.getHttpServer())
      .get(`/api/v1/maintenance-windows/${maintenance.body.id}`)
      .set("authorization", authorization)
      .expect(404);

    const objective = await request(app.getHttpServer())
      .post("/api/v1/objectives")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "API availability",
        resourceId: resource.body.id,
        targetPercent: 99.9,
        windowDays: 30,
        latencyTargetMs: 1_000,
      })
      .expect(201)
      .expect("location", /\/api\/v1\/objectives\//)
      .expect(({ body }) => expect(body.status).toBe("met"));
    await request(app.getHttpServer())
      .patch(`/api/v1/objectives/${objective.body.id}`)
      .set("authorization", authorization)
      .send({ targetPercent: 99.5 })
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ targetPercent: 99.5, status: "met" }));
    await request(app.getHttpServer())
      .get(`/api/v1/objectives?teamId=${teamId}&limit=1`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual([
          expect.objectContaining({ id: objective.body.id, title: "API availability" }),
        ]);
      });

    await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/availability-report`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ totalResults: 1, availabilityPercent: 100 });
        expect(body.daily).toHaveLength(1);
        expect(body.daily[0]).toMatchObject({
          up: 1,
          degraded: 0,
          down: 0,
          availabilityPercent: 100,
        });
      });

    await request(app.getHttpServer())
      .get(`/api/v1/resources/${resource.body.id}/technologies`)
      .set("authorization", authorization)
      .expect(200);
  });

  it("creates configurable dashboards and enforces every access mode", async () => {
    const testId = `${Date.now()}-${randomUUID()}`;
    const owner = await register(`dashboards-${testId}@example.com`, "Dashboard owner");
    const outsider = await register(`dash-out-${testId}@example.com`, "Dashboard outsider");
    const teamId = owner.teams[0]!.id;
    const authorization = `Bearer ${owner.accessToken}`;
    const outsiderAuthorization = `Bearer ${outsider.accessToken}`;
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Dashboard API", kind: "service" })
      .expect(201);
    const check = await request(app.getHttpServer())
      .post("/api/v1/checks")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "Dashboard health",
        type: "http",
        config: {
          target: { url: fixtureUrl, method: "GET" },
          expectedStatuses: [200],
          followRedirects: true,
          validateTls: true,
        },
        execution: { kind: "direct" },
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/checks/${check.body.id}/run`)
      .set("authorization", authorization)
      .expect(200);

    const createItems = () => [
      {
        id: randomUUID(),
        type: "metric",
        title: "Availability",
        width: 1,
        metric: "uptime",
        resourceId: resource.body.id,
        windowDays: 1,
      },
      {
        id: randomUUID(),
        type: "uptime",
        title: "Uptime history",
        width: 2,
        resourceId: resource.body.id,
        windowDays: 7,
      },
      {
        id: randomUUID(),
        type: "status",
        title: "Current state",
        width: 1,
        resourceId: resource.body.id,
      },
      {
        id: randomUUID(),
        type: "incidents",
        title: "Recent incidents",
        width: 3,
        resourceId: null,
        limit: 3,
      },
    ];
    const publicSlug = `dashboard-public-${Date.now()}`;
    const publicItems = createItems();
    const publicDashboard = await request(app.getHttpServer())
      .post("/api/v1/dashboards")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Public dashboard",
        slug: publicSlug,
        accessMode: "public",
        items: publicItems,
      })
      .expect(201);
    expect(publicDashboard.headers.location).toBe(`/api/v1/dashboards/${publicDashboard.body.id}`);
    expect(publicDashboard.body).toMatchObject({
      accessKey: null,
      title: "Public dashboard",
      accessMode: "public",
      itemCount: 4,
      hasAccessKey: false,
      uri: `mimorii://dashboard/${publicDashboard.body.id}`,
    });
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${publicDashboard.body.id}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items.map((item: { id: string }) => item.id)).toEqual([
          "item-1",
          "item-2",
          "item-3",
          "item-4",
        ]);
        expect(body.items.map((item: { width: number }) => item.width)).toEqual([1, 2, 1, 3]);
        expect(body.items[0]).toMatchObject({
          type: "metric",
          value: 100,
          resourceName: "Dashboard API",
        });
        expect(body.items[0]).not.toHaveProperty("resourceId");
        expect(body.items[0].id).not.toBe(publicItems[0]!.id);
        expect(body.items[1].dailyUptime).toHaveLength(7);
        expect(body.items[2]).toMatchObject({ type: "status", status: "up" });
      });

    const privateSlug = `dashboard-private-${Date.now()}`;
    const privateDashboard = await request(app.getHttpServer())
      .post("/api/v1/dashboards")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Private dashboard",
        slug: privateSlug,
        accessMode: "private",
        items: createItems(),
      })
      .expect(201);
    const privateId = privateDashboard.body.id as string;
    await request(app.getHttpServer()).get(`/api/v1/public-dashboards/${privateId}`).expect(401);
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${privateId}`)
      .set("authorization", authorization)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${privateId}`)
      .set("authorization", outsiderAuthorization)
      .expect(404);

    const protectedSlug = `dashboard-protected-${Date.now()}`;
    const protectedItems = createItems();
    const protectedDashboard = await request(app.getHttpServer())
      .post("/api/v1/dashboards")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Protected dashboard",
        slug: protectedSlug,
        accessMode: "protected",
        items: protectedItems,
      })
      .expect(201);
    const protectedId = protectedDashboard.body.id as string;
    const originalKey = protectedDashboard.body.accessKey as string;
    expect(originalKey).toMatch(/^mim_dash_[A-Za-z0-9_-]{43}$/);
    expect(protectedDashboard.body.hasAccessKey).toBe(true);
    const database = app.get(DatabaseService);
    const stored = await database.get<{ access_key_hash: string }>(
      "SELECT access_key_hash FROM dashboards WHERE id = ?",
      protectedId
    );
    expect(stored?.access_key_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored?.access_key_hash).not.toBe(originalKey);

    const missingKey = await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${protectedId}`)
      .expect(404);
    const invalidKey = await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${protectedId}`)
      .set("x-dashboard-key", "mim_dash_invalid")
      .expect(404);
    expect({ ...invalidKey.body, requestId: null }).toEqual({
      ...missingKey.body,
      requestId: null,
    });
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${protectedId}`)
      .set("x-dashboard-key", originalKey)
      .expect(200);

    const reordered = [
      { ...protectedItems[1]!, width: 3 },
      protectedItems[0]!,
      protectedItems[3]!,
      protectedItems[2]!,
    ];
    await request(app.getHttpServer())
      .patch(`/api/v1/dashboards/${protectedId}`)
      .set("authorization", authorization)
      .send({ items: reordered })
      .expect(200)
      .expect(({ body }) => {
        expect(body.items.map((item: { id: string }) => item.id)).toEqual(
          reordered.map((item) => item.id)
        );
        expect(body.items[0].width).toBe(3);
      });
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${protectedId}`)
      .set("x-dashboard-key", originalKey)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items.map((item: { title: string }) => item.title)).toEqual(
          reordered.map((item) => item.title)
        );
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/dashboards/${protectedId}`)
      .set("authorization", outsiderAuthorization)
      .send({ title: "Unauthorized change" })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/dashboards/${protectedId}/access-key`)
      .set("authorization", outsiderAuthorization)
      .expect(404);
    await request(app.getHttpServer())
      .post("/api/v1/dashboards")
      .send({
        teamId,
        title: "Bypass",
        slug: `bypass-${Date.now()}`,
        accessMode: "public",
        items: [],
      })
      .expect(401);

    const rotated = await request(app.getHttpServer())
      .post(`/api/v1/dashboards/${protectedId}/access-key`)
      .set("authorization", authorization)
      .expect(200);
    const rotatedKey = rotated.body.accessKey as string;
    expect(rotatedKey).not.toBe(originalKey);
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${protectedId}`)
      .set("x-dashboard-key", originalKey)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${protectedId}`)
      .set("x-dashboard-key", rotatedKey)
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/api/v1/dashboards/${protectedId}/access-key`)
      .set("authorization", authorization)
      .expect(204);
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${protectedId}`)
      .set("x-dashboard-key", rotatedKey)
      .expect(404);

    const dashboards = await request(app.getHttpServer())
      .get("/api/v1/dashboards")
      .query({ teamId })
      .set("authorization", authorization)
      .expect(200);
    expect(dashboards.body.items).toHaveLength(3);
    expect(dashboards.body.items[0]).not.toHaveProperty("accessKey");
    expect(dashboards.body.items[0]).not.toHaveProperty("items");
    await request(app.getHttpServer())
      .get(`/api/v1/dashboards/${protectedId}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items.map((item: { id: string }) => item.id)).toEqual(
          reordered.map((item) => item.id)
        );
        expect(body.items[1]).toMatchObject({ type: "metric", metric: "uptime", windowDays: 1 });
      });

    await request(app.getHttpServer())
      .delete(`/api/v1/dashboards/${publicDashboard.body.id}`)
      .set("authorization", authorization)
      .expect(204);
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${publicDashboard.body.id}`)
      .expect(404);
  });

  it("allows duplicate names and slugs while stable identifiers resolve each resource", async () => {
    const testId = randomUUID();
    const [firstAccount, secondAccount] = await Promise.all([
      register(`identifiers-a-${testId}@example.com`, "Default"),
      register(`identifiers-b-${testId}@example.com`, "Default"),
    ]);
    const firstTeam = firstAccount.teams[0]!;
    const secondTeam = secondAccount.teams[0]!;
    expect(firstTeam.title).toBe(secondTeam.title);
    expect(firstTeam.id).not.toBe(secondTeam.id);
    expect(firstTeam).not.toHaveProperty("slug");
    expect(secondTeam).not.toHaveProperty("slug");

    const firstAuthorization = `Bearer ${firstAccount.accessToken}`;
    const secondAuthorization = `Bearer ${secondAccount.accessToken}`;
    const [firstResource, secondResource] = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/resources")
        .set("authorization", firstAuthorization)
        .send({ teamId: firstTeam.id, title: "First API", kind: "service" }),
      request(app.getHttpServer())
        .post("/api/v1/resources")
        .set("authorization", secondAuthorization)
        .send({ teamId: secondTeam.id, title: "Second API", kind: "service" }),
    ]);
    expect([firstResource.status, secondResource.status]).toEqual([201, 201]);

    const sharedSlug = "service-health";
    const [firstDashboard, secondDashboard] = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/dashboards")
        .set("authorization", firstAuthorization)
        .send({
          teamId: firstTeam.id,
          title: "First dashboard",
          slug: sharedSlug,
          accessMode: "public",
          items: [],
        }),
      request(app.getHttpServer())
        .post("/api/v1/dashboards")
        .set("authorization", secondAuthorization)
        .send({
          teamId: secondTeam.id,
          title: "Second dashboard",
          slug: sharedSlug,
          accessMode: "public",
          items: [],
        }),
    ]);
    expect([firstDashboard.status, secondDashboard.status]).toEqual([201, 201]);
    const firstDashboardId = firstDashboard.body.id as string;
    const secondDashboardId = secondDashboard.body.id as string;
    expect(firstDashboardId).not.toBe(secondDashboardId);

    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${firstDashboardId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ id: firstDashboardId, title: "First dashboard" })
      );
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${secondDashboardId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ id: secondDashboardId, title: "Second dashboard" })
      );

    const [firstStatusPage, secondStatusPage] = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/status-pages")
        .set("authorization", firstAuthorization)
        .send({
          teamId: firstTeam.id,
          title: "First status",
          slug: sharedSlug,
          resourceIds: [firstResource.body.id],
          published: true,
        }),
      request(app.getHttpServer())
        .post("/api/v1/status-pages")
        .set("authorization", secondAuthorization)
        .send({
          teamId: secondTeam.id,
          title: "Second status",
          slug: sharedSlug,
          resourceIds: [secondResource.body.id],
          published: true,
        }),
    ]);
    expect([firstStatusPage.status, secondStatusPage.status]).toEqual([201, 201]);
    expect(firstStatusPage.body.id).not.toBe(secondStatusPage.body.id);

    await request(app.getHttpServer())
      .get(`/api/v1/public-status-pages/${firstStatusPage.body.id}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ id: firstStatusPage.body.id, title: "First status" })
      );
    await request(app.getHttpServer())
      .get(`/api/v1/public-status-pages/${secondStatusPage.body.id}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ id: secondStatusPage.body.id, title: "Second status" })
      );

    await request(app.getHttpServer())
      .patch(`/api/v1/dashboards/${firstDashboardId}`)
      .set("authorization", firstAuthorization)
      .send({ slug: "renamed-dashboard" })
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/public-dashboards/${firstDashboardId}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ id: firstDashboardId, slug: "renamed-dashboard" })
      );

    await request(app.getHttpServer())
      .patch(`/api/v1/status-pages/${firstStatusPage.body.id}`)
      .set("authorization", firstAuthorization)
      .send({ slug: "renamed-status" })
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/public-status-pages/${firstStatusPage.body.id}`)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ id: firstStatusPage.body.id, slug: "renamed-status" })
      );
  });

  it("delivers signed webhook notifications and records delivery state", async () => {
    const account: Registration = await signIn(app, "operations@example.com", "SecurePassword123");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const webhookUrl = new URL("/webhook", fixtureUrl).toString();
    const channelSecret = generateSecret();
    const channel = await request(app.getHttpServer())
      .post("/api/v1/notification-channels")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Operations webhook",
        type: "webhook",
        webhookUrl,
        webhookSecret: channelSecret,
        enabled: true,
      })
      .expect(201);
    expect(channel.body).toMatchObject({
      title: "Operations webhook",
      type: "webhook",
      target: webhookUrl,
    });

    const policy = await request(app.getHttpServer())
      .post("/api/v1/notification-policies")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Major production incidents",
        events: ["incident_opened", "incident_updated"],
        condition: {
          kind: "group",
          operator: "and",
          conditions: [
            { kind: "condition", field: "impact", operator: "in", value: ["major", "critical"] },
            {
              kind: "condition",
              field: "resourceTags",
              operator: "contains",
              value: "production",
            },
          ],
        },
        channelIds: [channel.body.id],
        enabled: true,
      })
      .expect(201);
    expect(policy.body).toMatchObject({
      condition: {
        kind: "group",
        operator: "and",
        conditions: [
          { kind: "condition", field: "impact", operator: "in", value: ["major", "critical"] },
          {
            kind: "condition",
            field: "resourceTags",
            operator: "contains",
            value: "production",
          },
        ],
      },
      channelIds: [channel.body.id],
    });

    const delivery = await request(app.getHttpServer())
      .post(`/api/v1/notification-channels/${channel.body.id}/test`)
      .set("authorization", authorization)
      .expect(200);
    expect(delivery.body).toMatchObject({ status: "delivered", attempts: 1 });
    const tested = webhookRequests.at(-1)!;
    expect(tested.headers.get("user-agent")).toBe("PurePortal-Webhooks/mimorii");
    expect(() => verifyWebhook(channelSecret, tested.headers, tested.body)).not.toThrow();
    expect(JSON.parse(tested.body)).toMatchObject({
      type: "mimorii.notification_channel.tested",
      tenant: null,
      subject: {
        uri: `mimorii://notification_channel/${channel.body.id}`,
        title: "Mimorii test notification",
      },
      data: { teamId, severity: "info" },
    });

    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Production worker", kind: "service", tags: ["production"] })
      .expect(201);
    await request(app.getHttpServer())
      .post("/api/v1/incidents")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Minor worker delay",
        impact: "minor",
        resourceIds: [resource.body.id],
        message: "The worker is delayed.",
      })
      .expect(201);
    const beforeMajor = await request(app.getHttpServer())
      .get("/api/v1/notification-deliveries")
      .query({ teamId })
      .set("authorization", authorization)
      .expect(200);
    expect(beforeMajor.body.items).toHaveLength(2);

    await request(app.getHttpServer())
      .post("/api/v1/incidents")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Production worker stopped",
        impact: "major",
        resourceIds: [resource.body.id],
        message: "The worker stopped.",
      })
      .expect(201);
    const routed = await request(app.getHttpServer())
      .get("/api/v1/notification-deliveries")
      .query({ teamId })
      .set("authorization", authorization)
      .expect(200);
    const routedId = routed.body.items[0].id;
    expect(routed.body.items[0]).toMatchObject({ event: "incident_opened", status: "pending" });
    process.env.MIMORII_SCHEDULER_ENABLED = "true";
    try {
      await app.get(NotificationsService).dispatch();
    } finally {
      process.env.MIMORII_SCHEDULER_ENABLED = "false";
    }
    await request(app.getHttpServer())
      .get("/api/v1/notification-deliveries")
      .query({ teamId, limit: 1 })
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual([expect.objectContaining({ status: "delivered" })]);
        expect(body.nextCursor).toEqual(expect.any(String));
      });
    expect(JSON.parse(webhookRequests.at(-1)!.body)).toMatchObject({
      type: "mimorii.incident.opened",
      data: { teamId, resourceIds: [resource.body.id] },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/notification-deliveries/${routedId}/retry`)
      .set("authorization", authorization)
      .expect(422);
    await app
      .get(DatabaseService)
      .run("UPDATE notification_deliveries SET status = 'failed' WHERE id = ?", routedId);
    await request(app.getHttpServer())
      .post(`/api/v1/notification-deliveries/${routedId}/retry`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe("delivered"));
    await request(app.getHttpServer())
      .patch(`/api/v1/notification-policies/${policy.body.id}`)
      .set("authorization", authorization)
      .send({
        title: "Production incidents",
        condition: {
          kind: "group",
          operator: "and",
          conditions: [
            {
              kind: "condition",
              field: "resourceTags",
              operator: "contains",
              value: "production",
            },
          ],
        },
      })
      .expect(200)
      .expect(({ body }) => expect(body.title).toBe("Production incidents"));
    await request(app.getHttpServer())
      .delete(`/api/v1/notification-policies/${policy.body.id}`)
      .set("authorization", authorization)
      .expect(204);
  });

  it("manages status pages and limits public subscriptions", async () => {
    const account = await register("status-pages@example.com", "Status operator");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Public site", kind: "service" })
      .expect(201);
    const created = await request(app.getHttpServer())
      .post("/api/v1/status-pages")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Public site status",
        slug: "public-site",
        resourceIds: [resource.body.id],
        published: true,
      })
      .expect(201);
    expect(created.headers.location).toBe(`/api/v1/status-pages/${created.body.id}`);
    expect(created.body).toMatchObject({
      title: "Public site status",
      publicUrl: expect.stringMatching(new RegExp(`/status/${created.body.id}/public-site$`)),
      uri: `mimorii://status_page/${created.body.id}`,
      subscriberCount: 0,
    });
    await request(app.getHttpServer())
      .get("/api/v1/status-pages")
      .query({ teamId })
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual([expect.objectContaining({ id: created.body.id })]);
        expect(body.nextCursor).toBeNull();
      });
    await request(app.getHttpServer())
      .get(`/api/v1/status-pages/${created.body.id}/subscribers`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body).toEqual({ items: [], nextCursor: null }));
    await request(app.getHttpServer())
      .get(`/api/public/status-pages/${created.body.id}/public-site/badge.svg`)
      .expect(200)
      .expect("content-type", /image\/svg\+xml/);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post(`/api/v1/public-status-pages/${created.body.id}/subscribers`)
        .send({ email: `reader-${attempt}@example.com` })
        .expect(422)
        .expect(({ body }) => expect(body.detail).toBe("Email subscriptions are unavailable"));
    }
    await request(app.getHttpServer())
      .post(`/api/v1/public-status-pages/${created.body.id}/subscribers`)
      .send({ email: "reader-6@example.com" })
      .expect(429)
      .expect(({ headers }) => expect(Number(headers["retry-after"])).toBeGreaterThan(0));
    await request(app.getHttpServer())
      .post("/api/v1/status-page-subscriptions/verify")
      .send({ token: "mim_status_unknown" })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/status-pages/${created.body.id}`)
      .set("authorization", authorization)
      .expect(204);
    await request(app.getHttpServer())
      .get(`/api/v1/public-status-pages/${created.body.id}`)
      .expect(404);
  });

  it("reports push capabilities and guards device registrations", async () => {
    const account = await register("push-devices@example.com", "Push operator");
    const authorization = `Bearer ${account.accessToken}`;
    await request(app.getHttpServer())
      .get("/api/v1/push-endpoints/capabilities")
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toEqual({
          endpoints: [],
          web: { available: false, vapidPublicKey: null },
          android: { available: false },
        })
      );
    await request(app.getHttpServer())
      .post("/api/v1/push-endpoints")
      .set("authorization", authorization)
      .send({
        platform: "android",
        deviceKey: randomUUID(),
        installationId: "invalid installation",
      })
      .expect(422);
    await request(app.getHttpServer())
      .post("/api/v1/push-endpoints")
      .set("authorization", authorization)
      .send({ platform: "android", deviceKey: randomUUID(), installationId: "firebase_fid-1" })
      .expect(422)
      .expect(({ body }) => expect(body.detail).toBe("Android push is not configured"));
    await request(app.getHttpServer())
      .delete(`/api/v1/push-endpoints/${randomUUID()}`)
      .set("authorization", authorization)
      .expect(404);
  });

  it("tracks heartbeat jobs, deadlines, incidents, recovery, and token rotation", async () => {
    const account = await register("heartbeats@example.com", "Heartbeat operator");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Nightly import", kind: "service" })
      .expect(201);
    const created = await request(app.getHttpServer())
      .post("/api/v1/heartbeats")
      .set("authorization", authorization)
      .send({
        teamId,
        resourceId: resource.body.id,
        title: "Import schedule",
        intervalSeconds: 60,
        graceSeconds: 0,
        maxRuntimeSeconds: 60,
      })
      .expect(201);
    expect(created.body).toMatchObject({
      heartbeat: { status: "pending", resourceName: "Nightly import", title: "Import schedule" },
    });
    expect(created.headers.location).toBe(`/api/v1/heartbeats/${created.body.heartbeat.id}`);
    expect(created.body.pingToken).toMatch(/^mim_hb_/);
    const token = created.body.pingToken as string;
    const statusPage = await request(app.getHttpServer())
      .post("/api/v1/status-pages")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Import status",
        slug: `import-${Date.now()}`,
        resourceIds: [resource.body.id],
        published: true,
        showUptime: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/heartbeats/${token}/start`)
      .send({ message: "Import started", metadata: { batch: 42 } })
      .expect(202)
      .expect(({ body }) => expect(body.status).toBe("up"));
    await request(app.getHttpServer())
      .post(`/api/heartbeats/${token}`)
      .send({ message: "Import complete", durationMs: 1_250, metadata: { records: 800 } })
      .expect(202);

    const database = app.get(DatabaseService);
    await database.run(
      "UPDATE heartbeat_monitors SET next_expected_at = ? WHERE id = ?",
      new Date(Date.now() - 1_000).toISOString(),
      created.body.heartbeat.id
    );
    process.env.MIMORII_SCHEDULER_ENABLED = "true";
    try {
      await app.get(HeartbeatsService).sweep();
    } finally {
      process.env.MIMORII_SCHEDULER_ENABLED = "false";
    }

    await request(app.getHttpServer())
      .get(`/api/v1/heartbeats/${created.body.heartbeat.id}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: "down" }));
    const activeIncidents = await request(app.getHttpServer())
      .get(`/api/v1/incidents?teamId=${teamId}&status=active&responseFormat=detailed`)
      .set("authorization", authorization)
      .expect(200);
    expect(activeIncidents.body.items[0]).toMatchObject({
      heartbeatId: created.body.heartbeat.id,
      status: "investigating",
    });
    await request(app.getHttpServer())
      .get(`/api/v1/resources/${resource.body.id}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe("down"));
    await request(app.getHttpServer())
      .get(`/api/v1/public-status-pages/${statusPage.body.id}`)
      .expect(200)
      .expect(({ body }) => expect(body.state).toBe("outage"));

    await request(app.getHttpServer())
      .post(`/api/heartbeats/${token}`)
      .send({ message: "Import recovered" })
      .expect(202)
      .expect(({ body }) => expect(body.status).toBe("up"));
    const history = await request(app.getHttpServer())
      .get(`/api/v1/heartbeats/${created.body.heartbeat.id}/history?limit=3`)
      .set("authorization", authorization)
      .expect(200);
    const olderHistory = await request(app.getHttpServer())
      .get(
        `/api/v1/heartbeats/${created.body.heartbeat.id}/history?cursor=${history.body.nextCursor}`
      )
      .set("authorization", authorization)
      .expect(200);
    expect(olderHistory.body.nextCursor).toBeNull();
    expect(
      [...history.body.items, ...olderHistory.body.items].map(
        (event: { type: string }) => event.type
      )
    ).toEqual(["succeeded", "missed", "succeeded", "started"]);
    await request(app.getHttpServer())
      .get(`/api/v1/heartbeats/${created.body.heartbeat.id}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ runs30d: 3, successfulRuns30d: 2 });
        expect(body.successRate30d).toBeCloseTo(66.67, 1);
        expect(body.averageDurationMs30d).toBe(1_250);
      });
    await request(app.getHttpServer())
      .get(`/api/v1/public-status-pages/${statusPage.body.id}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.state).toBe("operational");
        expect(body.components[0].uptime30d).toBeCloseTo(66.67, 1);
      });
    await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/availability-report?resourceId=${resource.body.id}`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.totalResults).toBe(3);
        expect(body.availabilityPercent).toBeCloseTo(66.67, 1);
      });
    await request(app.getHttpServer())
      .post("/api/v1/objectives")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Import reliability",
        resourceId: resource.body.id,
        targetPercent: 99,
        windowDays: 7,
      })
      .expect(201)
      .expect(({ body }) => {
        expect(body.status).toBe("breached");
        expect(body.availabilityPercent).toBeCloseTo(66.67, 1);
      });
    await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/overview`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ heartbeats: 1, passing: 1, down: 0 }));

    const rotated = await request(app.getHttpServer())
      .post(`/api/v1/heartbeats/${created.body.heartbeat.id}/rotate-token`)
      .set("authorization", authorization)
      .expect(200);
    await request(app.getHttpServer()).post(`/api/heartbeats/${token}`).send({}).expect(404);
    await request(app.getHttpServer())
      .post(`/api/heartbeats/${rotated.body.pingToken}`)
      .expect(202);
    await request(app.getHttpServer())
      .patch(`/api/v1/heartbeats/${created.body.heartbeat.id}`)
      .set("authorization", authorization)
      .send({ enabled: false })
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe("paused"));
    await request(app.getHttpServer())
      .post(`/api/heartbeats/${rotated.body.pingToken}`)
      .send({})
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/heartbeats?teamId=${teamId}&query=import`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toHaveLength(1);
        expect(body.items[0]).toMatchObject({ title: "Import schedule", status: "paused" });
        expect(body.items[0]).not.toHaveProperty("timeline");
      });
    await request(app.getHttpServer())
      .delete(`/api/v1/heartbeats/${created.body.heartbeat.id}`)
      .set("authorization", authorization)
      .expect(204);
  });

  it("creates, uses, and revokes personal access tokens", async () => {
    const account = await register("automation@example.com", "Automation owner");
    const authorization = `Bearer ${account.accessToken}`;
    const teamId = account.teams[0]!.id;

    await request(app.getHttpServer())
      .post("/api/v1/access-tokens")
      .set("authorization", authorization)
      .send({
        name: "Too long",
        scopes: ["mcp:read"],
        expiresAt: new Date(Date.now() + 400 * 86_400_000).toISOString(),
      })
      .expect(422);
    const readToken = await createAccessToken(authorization, "Audit export", ["mcp:read"]);
    expect(readToken.token).toMatch(/^mimorii_/);
    const writeToken = await createAccessToken(authorization, "Deployment automation", [
      "mcp:read",
      "mcp:write",
    ]);

    await request(app.getHttpServer())
      .get("/api/v1/teams")
      .set("authorization", `Bearer ${readToken.token}`)
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/teams/${teamId}`)
      .set("authorization", `Bearer ${readToken.token}`)
      .send({ title: "Renamed by read token" })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/teams/${teamId}`)
      .set("authorization", `Bearer ${writeToken.token}`)
      .send({ title: "Renamed by token" })
      .expect(200);
    await request(app.getHttpServer())
      .post("/api/v1/access-tokens")
      .set("authorization", `Bearer ${writeToken.token}`)
      .send({
        name: "Self-issued",
        scopes: ["mcp:read"],
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .expect(403);

    await callMcp(account.accessToken, mcpRequest("tools/list", {}))
      .expect(401)
      .expect(({ headers }) =>
        expect(headers["www-authenticate"]).toContain(
          'resource_metadata="http://localhost:4310/.well-known/oauth-protected-resource/mcp"'
        )
      );
    await callMcp(readToken.token, mcpRequest("tools/list", {}))
      .expect(200)
      .expect(({ body }) =>
        expect(body.result.tools.map((tool: { name: string }) => tool.name)).toEqual(
          expect.arrayContaining(["search_operations", "run_read_operation", "show_team_health"])
        )
      );
    await callMcp(
      readToken.token,
      mcpRequest(
        "tools/call",
        { name: "run_read_operation", arguments: { operation: "list_teams", input: {} } },
        "run_read_operation"
      )
    )
      .expect(200)
      .expect(({ body }) =>
        expect(body.result.structuredContent.result.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: teamId, title: "Renamed by token" }),
          ])
        )
      );

    await request(app.getHttpServer())
      .get("/api/v1/connected-apps")
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: readToken.id,
              kind: "personal_access_token",
              name: "Audit export",
              lastUsedAt: expect.any(String),
            }),
          ])
        )
      );
    await request(app.getHttpServer())
      .delete(`/api/v1/connected-apps/${readToken.id}`)
      .set("authorization", authorization)
      .expect(204);
    await request(app.getHttpServer())
      .get("/api/v1/teams")
      .set("authorization", `Bearer ${readToken.token}`)
      .expect(401);

    await request(app.getHttpServer())
      .post("/api/v1/password-changes")
      .set("authorization", authorization)
      .send({ currentPassword: "SecurePassword123", newPassword: "AnotherSecurePassword456" })
      .expect(200);
    await request(app.getHttpServer())
      .get("/api/v1/teams")
      .set("authorization", `Bearer ${writeToken.token}`)
      .expect(401);
  });

  it("authorizes remote MCP clients through the consent API", async () => {
    const account = await register("mcp-oauth@example.com", "MCP operator");
    const authorization = `Bearer ${account.accessToken}`;
    const teamId = account.teams[0]!.id;
    const createdResource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "OAuth target", kind: "service" })
      .expect(201);
    const redirectUri = "http://127.0.0.1:9211/callback";
    const resource = "http://localhost:4310/mcp";
    const verifier = "e".repeat(64);
    const codeChallenge = createHash("sha256").update(verifier).digest("base64url");

    await request(app.getHttpServer())
      .get("/.well-known/oauth-protected-resource/mcp")
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          resource,
          authorization_servers: ["http://localhost:4310"],
        })
      );
    await request(app.getHttpServer())
      .get("/.well-known/oauth-authorization-server")
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          issuer: "http://localhost:4310",
          client_id_metadata_document_supported: true,
          code_challenge_methods_supported: ["S256"],
        })
      );
    const registered = await request(app.getHttpServer())
      .post("/oauth/register")
      .send({
        client_name: "MCP test client",
        redirect_uris: [redirectUri],
        application_type: "native",
        token_endpoint_auth_method: "none",
      })
      .expect(201);
    const clientId: string = registered.body.client_id;

    const authorize = async (scope: string, state: string) => {
      const authorized = await request(app.getHttpServer())
        .get("/oauth/authorize")
        .query({
          response_type: "code",
          client_id: clientId,
          redirect_uri: redirectUri,
          scope,
          state,
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
          resource,
        })
        .expect(302);
      const consent = new URL(authorized.headers.location!);
      expect(consent.pathname).toBe("/oauth/consent");
      const requestId = consent.searchParams.get("request")!;
      await request(app.getHttpServer())
        .get(`/api/v1/authorization-requests/${requestId}`)
        .set("authorization", authorization)
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({
            status: "ready",
            clientName: "MCP test client",
            trust: { kind: "desktop" },
          })
        );
      const decision = await request(app.getHttpServer())
        .post(`/api/v1/authorization-requests/${requestId}/decide`)
        .set("authorization", authorization)
        .send({ decision: "allow", scopes: scope.split(" ") })
        .expect(200);
      const redirect = new URL(decision.body.location);
      expect(redirect.searchParams.get("state")).toBe(state);
      return request(app.getHttpServer())
        .post("/oauth/token")
        .type("form")
        .send({
          grant_type: "authorization_code",
          client_id: clientId,
          redirect_uri: redirectUri,
          code: redirect.searchParams.get("code"),
          code_verifier: verifier,
          resource,
        })
        .expect(200);
    };

    const readTokens = await authorize("mcp:read", "read-state");
    expect(readTokens.body).toMatchObject({ scope: "mcp:read", token_type: "Bearer" });
    await request(app.getHttpServer())
      .get("/api/v1/connected-apps")
      .set("authorization", `Bearer ${readTokens.body.access_token}`)
      .expect(403);
    await callMcp(
      readTokens.body.access_token,
      mcpRequest(
        "tools/call",
        {
          name: "run_write_operation",
          arguments: {
            operation: "update_resource",
            input: { resourceId: createdResource.body.id, title: "Denied" },
          },
        },
        "run_write_operation"
      )
    )
      .expect(403)
      .expect(({ headers }) =>
        expect(headers["www-authenticate"]).toContain('scope="mcp:read mcp:write"')
      );

    const writeTokens = await authorize("mcp:read mcp:write", "write-state");
    await callMcp(
      writeTokens.body.access_token,
      mcpRequest(
        "tools/call",
        {
          name: "run_write_operation",
          arguments: {
            operation: "update_resource",
            input: { resourceId: createdResource.body.id, title: "Updated through MCP" },
          },
        },
        "run_write_operation"
      )
    )
      .expect(200)
      .expect(({ body }) =>
        expect(body.result.structuredContent.result).toMatchObject({
          id: createdResource.body.id,
          title: "Updated through MCP",
        })
      );

    const rotated = await request(app.getHttpServer())
      .post("/oauth/token")
      .type("form")
      .send({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: readTokens.body.refresh_token,
        resource,
      })
      .expect(200);
    expect(rotated.body.refresh_token).not.toBe(readTokens.body.refresh_token);
    await callMcp(rotated.body.access_token, mcpRequest("tools/list", {})).expect(200);
    await request(app.getHttpServer())
      .post("/oauth/token")
      .type("form")
      .send({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: readTokens.body.refresh_token,
        resource,
      })
      .expect(400)
      .expect(({ body }) => expect(body.error).toBe("invalid_grant"));
    await callMcp(rotated.body.access_token, mcpRequest("tools/list", {})).expect(401);
  });

  it("manages team invitations and team settings", async () => {
    const account = await register("team-settings@example.com", "Team owner");
    const teamId = account.teams[0]!.id;
    const authorization = `Bearer ${account.accessToken}`;
    const invitation = await request(app.getHttpServer())
      .post(`/api/v1/teams/${teamId}/invitations`)
      .set("authorization", authorization)
      .send({ email: "pending@example.com", role: "viewer" })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/invitations`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.items).toEqual([
          expect.objectContaining({ id: invitation.body.id, status: "pending" }),
        ])
      );

    await request(app.getHttpServer())
      .delete(`/api/v1/teams/${teamId}/invitations/${invitation.body.id}`)
      .set("authorization", authorization)
      .expect(204);

    await request(app.getHttpServer())
      .patch(`/api/v1/teams/${teamId}`)
      .set("authorization", authorization)
      .send({ title: "Platform operations" })
      .expect(200)
      .expect(({ body }) => expect(body.title).toBe("Platform operations"));
    await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/audit-events?action=team.updated&limit=1`)
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toEqual({
          items: [
            expect.objectContaining({
              action: "team.updated",
              subjectType: "team",
              subjectId: teamId,
              actorName: "Team owner",
            }),
          ],
          nextCursor: null,
        })
      );

    const logoInput = await sharp({
      create: {
        width: 200,
        height: 100,
        channels: 4,
        background: { r: 30, g: 160, b: 90, alpha: 1 },
      },
    })
      .webp()
      .toBuffer();
    const logo = await request(app.getHttpServer())
      .post(`/api/v1/teams/${teamId}/logo`)
      .set("authorization", authorization)
      .attach("logo", logoInput, { filename: "logo.webp", contentType: "image/webp" })
      .expect(200);
    const servedLogo = await request(app.getHttpServer())
      .get(`/api/v1/teams/${teamId}/logo`)
      .set("authorization", authorization)
      .expect("content-type", /image\/png/)
      .expect(200);
    expect(await sharp(servedLogo.body).metadata()).toMatchObject({ format: "png" });
    await request(app.getHttpServer())
      .get("/api/v1/teams")
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) =>
        expect(body.items).toEqual([
          expect.objectContaining({ id: teamId, logoUpdatedAt: logo.body.logoUpdatedAt }),
        ])
      );

    await request(app.getHttpServer())
      .delete(`/api/v1/teams/${teamId}`)
      .set("authorization", authorization)
      .expect(204);
    await request(app.getHttpServer())
      .get("/api/v1/me")
      .set("authorization", authorization)
      .expect(200)
      .expect(({ body }) => expect(body.teams).toEqual([]));
    await request(app.getHttpServer())
      .post("/api/v1/teams")
      .set("authorization", authorization)
      .send({ title: "Recovered team" })
      .expect(201);
  });

  it("handles concurrent account creation with duplicate team names", async () => {
    const suffix = randomUUID().slice(0, 8);
    const registration = {
      name: "Concurrent account",
      email: `concurrent-${suffix}@example.com`,
      password: "SecurePassword123",
      acceptedTerms: true,
    };
    const duplicateResponses = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/users")
        .set("x-forwarded-for", clientAddress())
        .send(registration),
      request(app.getHttpServer())
        .post("/api/v1/users")
        .set("x-forwarded-for", clientAddress())
        .send(registration),
    ]);
    expect(duplicateResponses.map((response) => response.status).toSorted((a, b) => a - b)).toEqual(
      [200, 409]
    );

    const sameNameEmails = [`slug-a-${suffix}@example.com`, `slug-b-${suffix}@example.com`];
    const sameNameResponses = await Promise.all(
      sameNameEmails.map((email) =>
        request(app.getHttpServer())
          .post("/api/v1/users")
          .set("x-forwarded-for", clientAddress())
          .send({ ...registration, email })
      )
    );
    expect(sameNameResponses.map((response) => response.status)).toEqual([200, 200]);
    const [firstSameName, secondSameName] = await Promise.all(
      sameNameResponses.map(
        async (response, index) =>
          (await enrollAuthenticator(app, response.body, sameNameEmails[index]!)).session
      )
    );
    expect(firstSameName!.teams[0]!.title).toBe(secondSameName!.teams[0]!.title);
    expect(firstSameName!.teams[0]!.id).not.toBe(secondSameName!.teams[0]!.id);
  });

  it("sends Standard Webhooks events to the subscriptions of team members", async () => {
    const suffix = randomUUID().slice(0, 8);
    const member = await register(`webhooks-${suffix}@example.com`, "Webhook owner");
    const outsider = await register(`webhooks-outsider-${suffix}@example.com`, "Outsider");
    const authorization = `Bearer ${member.accessToken}`;
    const teamId = member.teams[0]!.id;

    const eventTypes = await request(app.getHttpServer())
      .get("/api/v1/event-types")
      .set("authorization", authorization)
      .expect(200);
    expect(eventTypes.body.items.map((event: { type: string }) => event.type)).toEqual([
      "mimorii.incident.opened",
      "mimorii.incident.resolved",
      "mimorii.log_alert.triggered",
      "mimorii.maintenance.ended",
      "mimorii.maintenance.started",
      "mimorii.monitor.down",
      "mimorii.monitor.up",
    ]);
    const document = await request(app.getHttpServer()).get("/api/v1/openapi.json").expect(200);
    expect(Object.keys(document.body.webhooks)).toContain("mimorii.monitor.down");

    await request(app.getHttpServer())
      .post("/api/v1/webhook-subscriptions")
      .set("authorization", authorization)
      .send({ url: "http://hooks.example.com/mimorii", eventTypes: ["mimorii.incident.opened"] })
      .expect(422);
    const writeToken = await createAccessToken(authorization, "Webhook automation", [
      "mcp:read",
      "mcp:write",
    ]);
    await request(app.getHttpServer())
      .post("/api/v1/webhook-subscriptions")
      .set("authorization", `Bearer ${writeToken.token}`)
      .send({ url: "https://hooks.example.com/mimorii", eventTypes: ["mimorii.incident.opened"] })
      .expect(403);
    const subscription = await request(app.getHttpServer())
      .post("/api/v1/webhook-subscriptions")
      .set("authorization", authorization)
      .send({
        url: "https://hooks.example.com/mimorii",
        eventTypes: ["mimorii.incident.opened", "mimorii.incident.resolved"],
      })
      .expect(201);
    expect(subscription.body.secret).toMatch(/^whsec_/);
    expect(subscription.headers.location).toBe(
      `/api/v1/webhook-subscriptions/${subscription.body.id}`
    );
    await request(app.getHttpServer())
      .post("/api/v1/webhook-subscriptions")
      .set("authorization", `Bearer ${outsider.accessToken}`)
      .send({ url: "https://hooks.example.com/outsider", eventTypes: ["mimorii.incident.opened"] })
      .expect(201);

    const resource = await request(app.getHttpServer())
      .post("/api/v1/resources")
      .set("authorization", authorization)
      .send({ teamId, title: "Checkout", kind: "service" })
      .expect(201);
    const incident = await request(app.getHttpServer())
      .post("/api/v1/incidents")
      .set("authorization", authorization)
      .send({
        teamId,
        title: "Checkout errors",
        impact: "major",
        resourceIds: [resource.body.id],
        message: "Investigating.",
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incident.body.id}/updates`)
      .set("authorization", authorization)
      .send({ status: "resolved", message: "Fixed." })
      .expect(201);

    const deliveries = await request(app.getHttpServer())
      .get(`/api/v1/webhook-subscriptions/${subscription.body.id}/deliveries`)
      .set("authorization", authorization)
      .expect(200);
    expect(
      deliveries.body.items.map((delivery: { eventType: string }) => delivery.eventType)
    ).toEqual(["mimorii.incident.resolved", "mimorii.incident.opened"]);
    const database = app.get(DatabaseService);
    const stored = await database.all<{ payload: string; url: string }>(
      `SELECT d.payload, s.url FROM webhook_deliveries d
       JOIN webhook_subscriptions s ON s.id = d.subscription_id
       WHERE s.user_id IN (?, ?)`,
      [member.user.id, outsider.user.id]
    );
    expect(stored.map((row) => row.url)).toEqual([
      "https://hooks.example.com/mimorii",
      "https://hooks.example.com/mimorii",
    ]);
    const opened = stored
      .map((row) => JSON.parse(row.payload) as { type: string })
      .find((envelope) => envelope.type === "mimorii.incident.opened");
    expect(opened).toMatchObject({
      type: "mimorii.incident.opened",
      tenant: null,
      subject: {
        uri: `mimorii://incident/${incident.body.id}`,
        webUrl: expect.stringMatching(new RegExp(`/open/incident/${incident.body.id}$`)),
        title: "Checkout errors",
      },
      data: { teamId, source: "manual", impact: "major" },
    });

    await request(app.getHttpServer())
      .delete(`/api/v1/webhook-subscriptions/${subscription.body.id}`)
      .set("authorization", `Bearer ${outsider.accessToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/webhook-subscriptions/${subscription.body.id}`)
      .set("authorization", authorization)
      .expect(204);
  });

  it("enforces and performs Global Administrator workflows", async () => {
    const suffix = randomUUID().slice(0, 8);
    const ordinaryEmail = `ordinary-${suffix}@example.com`;
    const administratorEmail = `global-admin-${suffix}@example.com`;
    const ordinary = await register(ordinaryEmail, "Ordinary user");
    const administrator = await register(administratorEmail, "Global administrator");
    const database = app.get(DatabaseService);
    await seedGlobalAdministrator(database, administrator.user.id, {
      NODE_ENV: "development",
    });
    const signedInAdministrator = await signIn(app, administratorEmail, "SecurePassword123");
    expect(signedInAdministrator.user.isGlobalAdmin).toBe(true);
    const adminAuthorization = `Bearer ${signedInAdministrator.accessToken}`;

    await request(app.getHttpServer()).get("/api/v1/platform-statistics").expect(401);
    await request(app.getHttpServer())
      .get("/api/v1/platform-statistics")
      .set("authorization", `Bearer ${ordinary.accessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/platform-users/${administrator.user.id}`)
      .set("authorization", `Bearer ${ordinary.accessToken}`)
      .send({
        isGlobalAdmin: false,
        disabled: false,
        expectedIsGlobalAdmin: true,
        expectedDisabled: false,
      })
      .expect(403);

    const ordinaryPersonalToken = await createAccessToken(
      `Bearer ${ordinary.accessToken}`,
      "Ordinary automation",
      ["mcp:read"]
    );
    const personalToken = await createAccessToken(adminAuthorization, "Administrator automation", [
      "mcp:read",
      "mcp:write",
    ]);
    await request(app.getHttpServer())
      .get("/api/v1/platform-statistics")
      .set("authorization", `Bearer ${personalToken.token}`)
      .expect(403);

    const billingPlan = await request(app.getHttpServer())
      .get("/api/v1/billing-plans/current")
      .query({ channel: "google_play" })
      .set("authorization", `Bearer ${ordinary.accessToken}`)
      .expect(200);
    expect(billingPlan.body).toMatchObject({ plan: expect.any(String), offers: expect.any(Array) });
    await request(app.getHttpServer())
      .get("/api/v1/billing-plans/current")
      .set("authorization", `Bearer ${ordinaryPersonalToken.token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/v1/checkouts")
      .set("authorization", `Bearer ${ordinary.accessToken}`)
      .send({ offerId: "mimorii.plus.monthly.v1" })
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/v1/purchase-restorations")
      .set("authorization", `Bearer ${ordinary.accessToken}`)
      .send({})
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/v1/platform-statistics")
      .set("authorization", adminAuthorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.totalUsers).toBeGreaterThanOrEqual(2);
        expect(body.globalAdministrators).toBeGreaterThanOrEqual(1);
        expect(body.registrations).toBeInstanceOf(Array);
      });

    await request(app.getHttpServer())
      .get(`/api/v1/platform-users?search=${encodeURIComponent(ordinaryEmail)}`)
      .set("authorization", adminAuthorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body.totalCount).toBe(1);
        expect(body.items[0]).toMatchObject({
          id: ordinary.user.id,
          email: ordinaryEmail,
          disabledAt: null,
          isGlobalAdmin: false,
        });
        expect(body.items[0]).not.toHaveProperty("passwordHash");
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/platform-users/${ordinary.user.id}`)
      .set("authorization", adminAuthorization)
      .send({
        isGlobalAdmin: false,
        disabled: true,
        expectedIsGlobalAdmin: false,
        expectedDisabled: false,
      })
      .expect(200)
      .expect(({ body }) => expect(body.disabledAt).toEqual(expect.any(String)));
    await request(app.getHttpServer())
      .get("/api/v1/me")
      .set("authorization", `Bearer ${ordinary.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .get("/api/v1/teams")
      .set("authorization", `Bearer ${ordinaryPersonalToken.token}`)
      .expect(401);
    await request(app.getHttpServer())
      .post("/api/v1/sessions")
      .set("x-forwarded-for", clientAddress())
      .send({ email: ordinaryEmail, password: "SecurePassword123" })
      .expect(401);

    await request(app.getHttpServer())
      .patch(`/api/v1/platform-users/${ordinary.user.id}`)
      .set("authorization", adminAuthorization)
      .send({
        isGlobalAdmin: true,
        disabled: false,
        expectedIsGlobalAdmin: false,
        expectedDisabled: true,
      })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/platform-users/${ordinary.user.id}`)
      .set("authorization", adminAuthorization)
      .send({
        isGlobalAdmin: false,
        disabled: false,
        expectedIsGlobalAdmin: false,
        expectedDisabled: true,
      })
      .expect(409);
    const ordinaryLogin = await signIn(app, ordinaryEmail, "SecurePassword123");
    await request(app.getHttpServer())
      .patch(`/api/v1/platform-users/${ordinary.user.id}`)
      .set("authorization", adminAuthorization)
      .send({
        isGlobalAdmin: false,
        disabled: false,
        expectedIsGlobalAdmin: true,
        expectedDisabled: false,
      })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/platform-users/${ordinary.user.id}/revoke-sessions`)
      .set("authorization", adminAuthorization)
      .expect(200);
    await request(app.getHttpServer())
      .get("/api/v1/me")
      .set("authorization", `Bearer ${ordinaryLogin.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .patch(`/api/v1/platform-users/${administrator.user.id}`)
      .set("authorization", adminAuthorization)
      .send({
        isGlobalAdmin: false,
        disabled: false,
        expectedIsGlobalAdmin: true,
        expectedDisabled: false,
      })
      .expect(403);

    const originalSettings = await request(app.getHttpServer())
      .get("/api/v1/platform-settings")
      .set("authorization", adminAuthorization)
      .expect(200);
    const changedSettings = await request(app.getHttpServer())
      .patch("/api/v1/platform-settings")
      .set("authorization", adminAuthorization)
      .send({
        registrationEnabled: false,
        expectedRevision: originalSettings.body.revision,
      })
      .expect(200);
    try {
      await request(app.getHttpServer())
        .patch("/api/v1/platform-settings")
        .set("authorization", adminAuthorization)
        .send({
          registrationEnabled: true,
          expectedRevision: originalSettings.body.revision,
        })
        .expect(409);
      await request(app.getHttpServer())
        .post("/api/v1/users")
        .set("x-forwarded-for", clientAddress())
        .send({
          name: "Closed registration",
          email: `closed-${suffix}@example.com`,
          password: "SecurePassword123",
          acceptedTerms: true,
        })
        .expect(403);
      await request(app.getHttpServer())
        .get("/api/v1/platform-audit-events")
        .set("authorization", adminAuthorization)
        .expect(200)
        .expect(({ body }) =>
          expect(body.items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ action: "platform.settings_updated" }),
              expect.objectContaining({ action: "global_admin.user_access_updated" }),
            ])
          )
        );
    } finally {
      await request(app.getHttpServer())
        .patch("/api/v1/platform-settings")
        .set("authorization", adminAuthorization)
        .send({
          registrationEnabled: originalSettings.body.registrationEnabled,
          expectedRevision: changedSettings.body.revision,
        })
        .expect(200);
    }
  });
});
