import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MailService } from "../src/mail/mail.service.js";
import { registerAccount } from "./fixtures/accounts.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);

describe.skipIf(!databaseConfigured)("Connected app alerts", () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.MIMORII_JWT_SECRET = "test-only-secret-with-at-least-thirty-two-characters";
    process.env.MIMORII_SCHEDULER_ENABLED = "false";
    process.env.MIMORII_RATE_LIMIT = "10000";
    process.env.PUBLIC_ORIGIN = "http://localhost:4310";
    const { createApplication } = await import("../src/bootstrap.js");
    app = await createApplication();
    await app.init();
  }, 300_000);

  afterAll(async () => {
    if (app) await app.close();
  }, 60_000);

  function callTool(token: string, name: string) {
    return request(app.getHttpServer())
      .post("/mcp")
      .set("host", "localhost:4310")
      .set("authorization", `Bearer ${token}`)
      .set("accept", "application/json, text/event-stream")
      .set("mcp-protocol-version", "2026-07-28")
      .set("mcp-method", "tools/call")
      .set("mcp-name", name)
      .send({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name,
          arguments: {},
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "e2e-client", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      })
      .expect(200);
  }

  it("emails the owner once a day per alert kind", async () => {
    const mail = app.get(MailService);
    vi.spyOn(mail, "available").mockResolvedValue(true);
    const send = vi.spyOn(mail, "send").mockResolvedValue();
    const email = `alerts-${randomUUID().slice(0, 8)}@example.com`;
    const owner = await registerAccount(app, { name: "Alert Owner", email });
    const created = await request(app.getHttpServer())
      .post("/api/v1/access-tokens")
      .set(owner.session)
      .send({
        name: "Night agent",
        scopes: ["mcp:read"],
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .expect(201);
    const { id, token } = created.body as { id: string; token: string };

    await callTool(token, "list_teams");
    await callTool(token, "list_event_types");

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      email,
      "Night agent used a new tool",
      `Night agent called list_teams for the first time.\n\nReview or revoke it: http://localhost:4310/settings/connected-apps?app=${id}`
    );
  });
});
