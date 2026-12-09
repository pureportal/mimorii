import { writeFile } from "node:fs/promises";
import { createContext, exportSnapshot } from "@pureportal/conformance";
import { it } from "vitest";
import { registerAccount } from "./fixtures/two-factor.js";
import { startConformanceServer } from "./fixtures/conformance-server.js";

it("exports the tool snapshot", async () => {
  const server = await startConformanceServer();
  try {
    const session = await registerAccount(server.app, {
      name: "Snapshot",
      email: `snapshot-${Date.now()}@example.com`,
      password: "SecurePassword123",
    });
    const created = await fetch(`${server.origin}/api/v1/access-tokens`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Snapshot",
        scopes: ["mcp:read", "mcp:write"],
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    });
    const { token } = (await created.json()) as { token: string };
    const context = {
      ...createContext({
        url: server.origin,
        slug: "mimorii",
        title: "Mimorii",
        signIn: async () => session.accessToken,
        personalAccessToken: async () => token,
      }),
      writeToken: async () => token,
    };
    const snapshot = await exportSnapshot(context);
    await writeFile(
      new URL("../../../openapi/mimorii.tools.json", import.meta.url),
      `${JSON.stringify(snapshot, null, 2)}\n`
    );
  } finally {
    await server.close();
  }
});
