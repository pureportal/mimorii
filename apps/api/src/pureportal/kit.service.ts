import { androidClient } from "@mimorii/contracts";
import { Injectable, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { idempotencyMigrations } from "@pureportal/api/pg";
import { authMigrations } from "@pureportal/auth";
import { createAuthorizationServer, guardedClientDocumentFetcher } from "@pureportal/oauth";
import { createPgOAuthStore, oauthMigrations, runMigrations } from "@pureportal/oauth/pg";
import { createPgAuditStore, serverMigrations } from "@pureportal/server/pg";
import { createPgWebhookStore, webhookMigrations } from "@pureportal/webhooks/pg";
import pg from "pg";
import { publicBaseUrl } from "../common/public-url.js";
import { serverSecret } from "../common/server-secret.js";
import { TITLE } from "../contract/index.js";
import { SLUG } from "../contract/shared.js";
import { DatabaseInitService } from "../database/database-init.service.js";
import { databaseUrl } from "../mikro-orm.config.js";

@Injectable()
export class KitService implements OnModuleInit, OnApplicationShutdown {
  readonly pool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
  readonly authorizationServer = createAuthorizationServer({
    issuer: publicBaseUrl(),
    resourceName: TITLE,
    tokenPrefix: SLUG,
    secret: serverSecret(),
    store: createPgOAuthStore(this.pool),
    fetchClientDocument: guardedClientDocumentFetcher(),
    firstPartyClients: [
      {
        clientId: androidClient.clientId,
        name: androidClient.name,
        redirectUris: [androidClient.redirectUri],
      },
    ],
  });
  readonly auditStore = createPgAuditStore(this.pool);
  readonly webhookStore = createPgWebhookStore(this.pool);

  constructor(private readonly databaseInit: DatabaseInitService) {}

  async onModuleInit(): Promise<void> {
    await this.databaseInit.waitUntilReady();
    await runMigrations(this.pool, [
      ...authMigrations,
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
