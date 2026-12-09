import type { INestApplication } from "@nestjs/common";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { grantPlus } from "../../src/billing/billing.fixtures.js";

const CLIENT_PUBLIC = fileURLToPath(new URL("../../../client/public/", import.meta.url));

export interface ConformanceServer {
  app: INestApplication;
  origin: string;
  close(): Promise<void>;
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function clientDist(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "mimorii-client-"));
  await writeFile(join(directory, "index.html"), "<!doctype html><title>Mimorii</title>");
  for (const icon of ["icon.svg", "icon-512.png"]) {
    await copyFile(join(CLIENT_PUBLIC, icon), join(directory, icon));
  }
  return directory;
}

export async function startConformanceServer(): Promise<ConformanceServer> {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const dist = await clientDist();
  process.env.MIMORII_JWT_SECRET = "test-only-secret-with-at-least-thirty-two-characters";
  process.env.MIMORII_SCHEDULER_ENABLED = "false";
  process.env.MIMORII_RATE_LIMIT = "10000";
  process.env.MIMORII_CLIENT_DIST = dist;
  process.env.PUBLIC_ORIGIN = origin;
  grantPlus();
  const { createApplication } = await import("../../src/bootstrap.js");
  const app = await createApplication();
  await app.listen(port, "127.0.0.1");
  return {
    app,
    origin,
    close: async () => {
      await app.close();
      await rm(dist, { recursive: true, force: true });
    },
  };
}
