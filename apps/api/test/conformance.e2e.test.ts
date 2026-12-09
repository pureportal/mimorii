import { readFile } from "node:fs/promises";
import type { ToolSnapshot } from "@pureportal/catalog";
import { conformanceClientDocuments } from "@pureportal/conformance";
import { conformanceSuite } from "@pureportal/conformance/vitest";
import { randomUUID } from "node:crypto";
import { afterAll, describe, vi } from "vitest";
import type { AuthSession } from "../src/contract/account.js";
import { registerAccount } from "./fixtures/two-factor.js";
import { startConformanceServer, type ConformanceServer } from "./fixtures/conformance-server.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);
const SNAPSHOT = new URL("../../../openapi/mimorii.tools.json", import.meta.url);

const { CLIENT_DOCUMENT, MISMATCHED_DOCUMENT } = vi.hoisted(() => ({
  CLIENT_DOCUMENT: "https://conformance.pureportal.test/oauth/client.json",
  MISMATCHED_DOCUMENT: "https://conformance.pureportal.test/oauth/mismatched.json",
}));

vi.mock("@pureportal/oauth", async (importOriginal) => {
  const oauth = await importOriginal<typeof import("@pureportal/oauth")>();
  const documents = conformanceClientDocuments(CLIENT_DOCUMENT, MISMATCHED_DOCUMENT);
  const guarded = oauth.guardedClientDocumentFetcher(false);
  return {
    ...oauth,
    createAuthorizationServer: (options: Parameters<typeof oauth.createAuthorizationServer>[0]) =>
      oauth.createAuthorizationServer({
        ...options,
        fetchClientDocument: async (url) => {
          const document = documents[url];
          if (!document) return guarded(url);
          return {
            status: 200,
            headers: new Headers({
              "content-type": "application/json",
              "cache-control": "max-age=300",
            }),
            body: new TextEncoder().encode(JSON.stringify(document)),
          };
        },
      }),
  };
});

let server: ConformanceServer | undefined;

vi.setConfig({ hookTimeout: 300_000 });

async function api<T>(origin: string, session: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${origin}/api/v1${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${session}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok)
    throw new Error(`${path} returned ${response.status}: ${await response.text()}`);
  return (await response.json()) as T;
}

describe.skipIf(!databaseConfigured)("conformance", () => {
  conformanceSuite("Mimorii", async () => {
    server = await startConformanceServer();
    const { app, origin } = server;
    const register = (name: string) =>
      registerAccount(app, {
        name,
        email: `conformance-${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.com`,
        password: "SecurePassword123",
      });
    const sessions = new Map<string, Promise<AuthSession>>([["first", register("First")]]);
    const session = (user: string) => {
      if (!sessions.has(user)) sessions.set(user, register("Second"));
      return sessions.get(user)!.then((created) => created.accessToken);
    };
    const first = await sessions.get("first")!;
    const teamId = first.teams[0]!.id;
    for (const title of ["Checkout", "Billing"]) {
      await api(origin, first.accessToken, "/resources", { teamId, title, kind: "service" });
    }
    return {
      url: origin,
      slug: "mimorii",
      title: "Mimorii",
      signIn: session,
      consent: async ({ location, user, scopes }) => {
        const requestId = location.searchParams.get("request")!;
        const token = await session(user);
        const pending = await api<{ status: string; location?: string }>(
          origin,
          token,
          `/authorization-requests/${requestId}`
        );
        if (pending.status === "redirect") return new URL(pending.location!);
        const decided = await api<{ location: string }>(
          origin,
          token,
          `/authorization-requests/${requestId}/decide`,
          { decision: "allow", scopes }
        );
        return new URL(decided.location);
      },
      personalAccessToken: async () =>
        (
          await api<{ token: string }>(origin, first.accessToken, "/access-tokens", {
            name: "Conformance",
            scopes: ["mcp:read", "mcp:write"],
            expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          })
        ).token,
      clientMetadata: { valid: CLIENT_DOCUMENT, mismatched: MISMATCHED_DOCUMENT },
      snapshot: JSON.parse(await readFile(SNAPSHOT, "utf8")) as ToolSnapshot,
    };
  });

  afterAll(async () => {
    await server?.close();
  });
});
