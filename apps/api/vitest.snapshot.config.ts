import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: { MIMORII_TRUST_PROXY: "loopback" },
    include: ["test/tools-snapshot.export.ts"],
    hookTimeout: 600_000,
    testTimeout: 600_000,
  },
});
