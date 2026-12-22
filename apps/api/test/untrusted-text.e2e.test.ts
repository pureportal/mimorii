import { UNTRUSTED_DESCRIPTION } from "@pureportal/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startConformanceServer, type ConformanceServer } from "./fixtures/conformance-server.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);

vi.setConfig({ hookTimeout: 300_000 });

interface Schema {
  description?: string;
  anyOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
}

interface Document {
  paths: Record<
    string,
    Record<string, { responses: Record<string, { content?: Record<string, { schema: Schema }> }> }>
  >;
}

function isUntrusted(schema: Schema | undefined): boolean {
  return (
    schema?.description === UNTRUSTED_DESCRIPTION ||
    (schema?.anyOf ?? []).some((branch) => branch.description === UNTRUSTED_DESCRIPTION)
  );
}

describe.skipIf(!databaseConfigured)("untrusted text", () => {
  let server: ConformanceServer;

  beforeAll(async () => {
    server = await startConformanceServer();
  });

  afterAll(async () => {
    await server?.close();
  });

  it("marks text from other people and systems as untrusted", async () => {
    const response = await fetch(`${server.origin}/api/v1/openapi.json`);
    expect(response.status).toBe(200);
    const document = (await response.json()) as Document;
    const items = (path: string) =>
      document.paths[path]!.get!.responses["200"]!.content!["application/json"]!.schema.properties!
        .items!.items!.properties!;
    expect(isUntrusted(items("/status-pages").description)).toBe(true);
    expect(isUntrusted(items("/notification-deliveries").error)).toBe(true);
  });
});
