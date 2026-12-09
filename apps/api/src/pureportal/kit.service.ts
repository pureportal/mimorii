import { Injectable, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { idempotencyMigrations } from "@pureportal/api/pg";
import { createAuthorizationServer } from "@pureportal/oauth";
import { createPgOAuthStore, oauthMigrations, runMigrations } from "@pureportal/oauth/pg";
import { createPgAuditStore, serverMigrations } from "@pureportal/server/pg";
import { createPgWebhookStore, webhookMigrations } from "@pureportal/webhooks/pg";
import pg from "pg";
import { jwtSecret } from "../auth/jwt-secret.js";
import { publicBaseUrl } from "../common/public-url.js";
import { TITLE } from "../contract/index.js";
import { SLUG } from "../contract/shared.js";
import { DatabaseInitService } from "../database/database-init.service.js";
import { databaseConnection } from "../mikro-orm.config.js";

@Injectable()
export class KitService implements OnModuleInit, OnApplicationShutdown {
  readonly pool = new pg.Pool({
    host: databaseConnection.host,
    port: databaseConnection.port,
    database: databaseConnection.dbName,
    user: databaseConnection.user,
    password: databaseConnection.password,
    max: 5,
  });
  readonly authorizationServer = createAuthorizationServer({
    issuer: publicBaseUrl(),
    resourceName: TITLE,
    tokenPrefix: SLUG,
    secret: jwtSecret(),
    store: createPgOAuthStore(this.pool),
  });
  readonly auditStore = createPgAuditStore(this.pool);
  readonly webhookStore = createPgWebhookStore(this.pool);

  constructor(private readonly databaseInit: DatabaseInitService) {}

  async onModuleInit(): Promise<void> {
    await this.databaseInit.waitUntilReady();
    await runMigrations(this.pool, [
      ...oauthMigrations,
      ...idempotencyMigrations,
      ...serverMigrations,
      ...webhookMigrations,
    ]);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
