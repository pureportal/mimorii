const database = URL.parse(process.env.MIMORII_E2E_DATABASE_URL ?? "");
if (
  !database ||
  !["postgres:", "postgresql:"].includes(database.protocol) ||
  !/^\/[\w-]+_e2e$/.test(database.pathname) ||
  database.search ||
  database.hash
) {
  throw new Error("Set MIMORII_E2E_DATABASE_URL to a disposable database ending in _e2e.");
}

export const parityEnvironment = {
  DATABASE_URL: database.href,
  PUBLIC_ORIGIN: "http://localhost:4391",
  MIMORII_API_PORT: "4391",
  MIMORII_API_HOST: "127.0.0.1",
  MIMORII_JWT_SECRET: "parity-only-secret-with-at-least-thirty-two-characters",
};
