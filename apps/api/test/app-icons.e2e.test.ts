import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startConformanceServer, type ConformanceServer } from "./fixtures/conformance-server.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);

describe.skipIf(!databaseConfigured)("app icons", () => {
  let server: ConformanceServer;

  beforeAll(async () => {
    server = await startConformanceServer();
  }, 300_000);

  afterAll(async () => {
    await server?.close();
  });

  it.each(["/icon.svg", "/icon-512.png"])("lets other origins load %s", async (path) => {
    const response = await fetch(`${server.origin}${path}`);

    expect(response.status).toBe(200);
    expect(response.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
  });

  it("keeps the app page same-origin", async () => {
    const response = await fetch(`${server.origin}/`);

    expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  });
});
