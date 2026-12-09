import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import type { ParityOptions } from "@pureportal/parity/playwright";

const PORT = 4391;
const ORIGIN = `http://127.0.0.1:${PORT}`;

export default defineConfig<ParityOptions>({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: ORIGIN,
    parityDocument: fileURLToPath(new URL("../../openapi/mimorii.openapi.json", import.meta.url)),
    parityOutput: fileURLToPath(new URL("parity-results", import.meta.url)),
  },
  webServer: {
    command: "node ../api/dist/main.js",
    url: `${ORIGIN}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PUBLIC_ORIGIN: ORIGIN,
      MIMORII_API_PORT: String(PORT),
      MIMORII_CLIENT_DIST: fileURLToPath(new URL("dist", import.meta.url)),
      MIMORII_JWT_SECRET: "parity-only-secret-with-at-least-thirty-two-characters",
      MIMORII_SCHEDULER_ENABLED: "false",
      MIMORII_RATE_LIMIT: "10000",
    },
  },
});
