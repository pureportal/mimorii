import { randomUUID } from "node:crypto";
import { createContext, type ConformanceContext } from "@pureportal/conformance";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registerAccount } from "./fixtures/two-factor.js";
import { startConformanceServer, type ConformanceServer } from "./fixtures/conformance-server.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);

vi.setConfig({ hookTimeout: 300_000 });

describe.skipIf(!databaseConfigured)("MCP prompts", () => {
  let server: ConformanceServer;
  let context: ConformanceContext;
  let token: string;

  async function post<T>(session: string, path: string, body: unknown): Promise<T> {
    const response = await fetch(`${server.origin}/api/v1${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${session}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(response.ok).toBe(true);
    return (await response.json()) as T;
  }

  beforeAll(async () => {
    server = await startConformanceServer();
    const session = await registerAccount(server.app, {
      name: "Prompt Owner",
      email: `prompts-${randomUUID().slice(0, 8)}@example.com`,
      password: "SecurePassword123",
    });
    const teamId = session.teams[0]!.id;
    const resource = await post<{ id: string }>(session.accessToken, "/resources", {
      teamId,
      title: "Checkout API",
      kind: "service",
    });
    await post(session.accessToken, "/incidents", {
      teamId,
      title: "Checkout errors",
      impact: "major",
      resourceIds: [resource.id],
      message: "Payments fail.",
    });
    token = (
      await post<{ token: string }>(session.accessToken, "/access-tokens", {
        name: "Prompts",
        scopes: ["mcp:read"],
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      })
    ).token;
    context = createContext({
      url: server.origin,
      slug: "mimorii",
      title: "Mimorii",
      signIn: async () => session.accessToken,
      personalAccessToken: async () => token,
    });
  });

  afterAll(async () => {
    await server?.close();
  });

  it("lists the signature workflows", async () => {
    const response = await context.rpc("prompts/list", {}, { token });
    const prompts = (response.result as { prompts: { name: string }[] }).prompts;
    expect(prompts.map((prompt) => prompt.name)).toEqual([
      "triage_incident",
      "report_availability",
      "review_failing_monitors",
    ]);
  });

  it("completes open incidents of the caller's teams", async () => {
    const response = await context.rpc(
      "completion/complete",
      {
        ref: { type: "ref/prompt", name: "triage_incident" },
        argument: { name: "incident", value: "check" },
      },
      { token }
    );
    expect((response.result as { completion: { values: string[] } }).completion.values).toEqual([
      "Checkout errors",
    ]);
  });

  it("builds the triage prompt", async () => {
    const response = await context.rpc(
      "prompts/get",
      { name: "triage_incident", arguments: { incident: "Checkout errors" } },
      { token }
    );
    const messages = (response.result as { messages: { content: { text: string } }[] }).messages;
    expect(messages[0]!.content.text).toContain('"Checkout errors"');
  });
});
