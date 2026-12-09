import { Migrator } from "@mikro-orm/migrations";
import { defineConfig, PostgreSqlDriver } from "@mikro-orm/postgresql";
import { config as loadDotEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { types as postgresTypes } from "pg";

loadDotEnv({
  path: resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env"),
  quiet: true,
});

postgresTypes.setTypeParser(20, (value) => Number.parseInt(value, 10));
postgresTypes.setTypeParser(1700, (value) => Number.parseFloat(value));

function requiredDatabaseUrl(): string {
  const value = process.env.DATABASE_URL?.trim();
  if (!value) throw new Error("DATABASE_URL is required");
  if (!/^postgres(ql)?:$/.test(new URL(value).protocol)) {
    throw new Error("DATABASE_URL must be a postgres:// URL");
  }
  return value;
}

export const databaseUrl = requiredDatabaseUrl();

const databaseConfig = defineConfig({
  driver: PostgreSqlDriver,
  clientUrl: databaseUrl,
  entities: [],
  discovery: { warnWhenNoEntities: false },
  dynamicImportProvider: (modulePath) =>
    import(modulePath.startsWith("file:") ? modulePath : pathToFileURL(modulePath).href),
  extensions: [Migrator],
  allowGlobalContext: true,
  forceUtcTimezone: true,
  timezone: "Z",
  migrations: {
    path: "dist/database/migrations",
    pathTs: "src/database/migrations",
    glob: "!(*.d).{js,ts}",
  },
});

export default databaseConfig;
