import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import type { ParityOptions } from "@pureportal/parity/playwright";

import { parityEnvironment } from "./e2e/environment.ts";

export default defineConfig<ParityOptions>({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: parityEnvironment.PUBLIC_ORIGIN,
    parityDocument: fileURLToPath(new URL("../../openapi/mimorii.openapi.json", import.meta.url)),
    parityOutput: fileURLToPath(new URL("parity-results", import.meta.url)),
  },
  webServer: {
    command: "node ../api/dist/main.js",
    url: `${parityEnvironment.PUBLIC_ORIGIN}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...parityEnvironment,
      MIMORII_CLIENT_DIST: fileURLToPath(new URL("dist", import.meta.url)),
      MIMORII_SCHEDULER_ENABLED: "false",
      MIMORII_RATE_LIMIT: "10000",
    },
  },
});
