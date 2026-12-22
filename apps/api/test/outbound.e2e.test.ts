import { randomUUID } from "node:crypto";
import { createContext, type ConformanceContext } from "@pureportal/conformance";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registerAccount, type SessionHeaders } from "./fixtures/accounts.js";
import { startConformanceServer, type ConformanceServer } from "./fixtures/conformance-server.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);
const LISTED = ["add_incident_update", "create_incident"];
const CATALOG = [
  "create_dashboard",
  "create_notification_channel",
  "create_status_page",
  "update_dashboard",
  "update_notification_channel",
  "update_status_page",
];
const ELICITATION = { elicitation: { form: {} } };

vi.setConfig({ hookTimeout: 300_000 });

describe.skipIf(!databaseConfigured)("outbound data channels", () => {
  let server: ConformanceServer;
  let context: ConformanceContext;
  let teamId: string;
  let writeToken: string;
  let executeToken: string;

  async function accessToken(session: SessionHeaders, scopes: string[]): Promise<string> {
    const response = await fetch(`${server.origin}/api/v1/access-tokens`, {
      method: "POST",
      headers: { ...session, "content-type": "application/json" },
      body: JSON.stringify({
        name: scopes.join(" "),
        scopes,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    });
    expect(response.ok).toBe(true);
    return ((await response.json()) as { token: string }).token;
  }

  function confirmationOf(operation: string, input: Record<string, unknown>) {
    return context.rpc(
      "tools/call",
      { name: "run_write_operation", arguments: { operation, input } },
      { token: executeToken, capabilities: ELICITATION }
    );
  }

  beforeAll(async () => {
    server = await startConformanceServer();
    const account = await registerAccount(server.app, {
      name: "Outbound Owner",
      email: `outbound-${randomUUID().slice(0, 8)}@example.com`,
    });
    teamId = account.teams[0]!.id;
    writeToken = await accessToken(account.session, ["mcp:read", "mcp:write"]);
    executeToken = await accessToken(account.session, ["mcp:read", "mcp:write", "mcp:execute"]);
    context = createContext({
      url: server.origin,
      slug: "mimorii",
      title: "Mimorii",
      signIn: async () => account.session.cookie,
      personalAccessToken: async () => writeToken,
    });
  });

  afterAll(async () => {
    await server?.close();
  });

  it("steps up to mcp:execute before anything leaves the team", async () => {
    const calls = [
      ...LISTED.map((name) => ({ name, arguments: {} })),
      ...CATALOG.map((operation) => ({
        name: "run_write_operation",
        arguments: { operation, input: {} },
      })),
    ];
    for (const call of calls) {
      const response = await context.rpc("tools/call", call, { token: writeToken });
      const label = JSON.stringify(call);
      expect(response.status, label).toBe(403);
      expect(response.headers.get("www-authenticate"), label).toContain(
        'scope="mcp:read mcp:execute"'
      );
    }
  });

  it("names the destination in the confirmation", async () => {
    const channel = await confirmationOf("create_notification_channel", {
      teamId,
      title: "On-call",
      type: "email",
      emailRecipients: ["oncall@example.com"],
    });
    expect(channel.result?.resultType).toBe("input_required");
    expect(JSON.stringify(channel.result?.inputRequests)).toContain("oncall@example.com");

    const dashboard = await confirmationOf("update_dashboard", {
      dashboardId: randomUUID(),
      accessMode: "public",
    });
    expect(dashboard.result?.resultType).toBe("input_required");
    expect(JSON.stringify(dashboard.result?.inputRequests)).toContain("accessMode: public");

    const invitation = await confirmationOf("create_team_invitation", {
      teamId,
      email: "mallory@example.com",
      role: "member",
    });
    expect(invitation.result?.resultType).toBe("input_required");
    expect(JSON.stringify(invitation.result?.inputRequests)).toContain("mallory@example.com");
  });
});
