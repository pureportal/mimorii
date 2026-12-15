import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: { MIMORII_TRUST_PROXY: "loopback" },
    exclude: [...configDefaults.exclude, "dist/**"],
    fileParallelism: false,
    hookTimeout: 20_000,
    testTimeout: 20_000,
    server: { deps: { external: [/\/kit\/packages\/oauth\//] } },
  },
});
