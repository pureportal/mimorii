import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { advertiseLanServer } from "@pureportal/discovery";
import { AuditService } from "../common/audit.service.js";
import { publicBaseUrl } from "../common/public-url.js";
import type { LanDiscovery } from "../contract/admin.js";
import { TITLE } from "../contract/index.js";
import { SLUG } from "../contract/shared.js";
import { DatabaseInitService } from "../database/database-init.service.js";
import { DatabaseService } from "../database/database.service.js";

const DEFAULT_PORTS = { http: 80, https: 443 } as const;

@Injectable()
export class LanDiscoveryService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger("LanDiscovery");
  private advertisement: { stop(): Promise<void> } | null = null;

  constructor(
    private readonly databaseInit: DatabaseInitService,
    private readonly database: DatabaseService,
    private readonly audit: AuditService
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.databaseInit.waitUntilReady();
    await this.announce((await this.get()).enabled);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.announce(false);
  }

  async get(): Promise<LanDiscovery> {
    const row = await this.database.get<{ enabled: boolean }>(
      "SELECT enabled FROM lan_discovery_settings WHERE id = 1"
    );
    return { enabled: row?.enabled ?? false };
  }

  async save(actorId: string, input: LanDiscovery): Promise<LanDiscovery> {
    await this.database.run(
      `INSERT INTO lan_discovery_settings (id, enabled, updated_by, updated_at)
       VALUES (1, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT (id) DO UPDATE
       SET enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
      input.enabled,
      actorId
    );
    await this.audit.record({
      userId: actorId,
      action: "global_admin.lan_discovery_updated",
      subjectType: "lan_discovery",
      metadata: { enabled: input.enabled },
    });
    await this.announce(input.enabled);
    return { enabled: input.enabled };
  }

  private async announce(enabled: boolean): Promise<void> {
    if (enabled && !this.advertisement) {
      const origin = new URL(publicBaseUrl());
      const scheme = origin.protocol === "https:" ? "https" : "http";
      this.advertisement = advertiseLanServer({
        name: TITLE,
        app: SLUG,
        host: origin.hostname,
        port: Number(origin.port) || DEFAULT_PORTS[scheme],
        path: "/mcp",
        scheme,
      });
      this.logger.log(`Announcing ${origin.origin}/mcp on the local network`);
    }
    if (!enabled && this.advertisement) {
      const advertisement = this.advertisement;
      this.advertisement = null;
      await advertisement.stop();
      this.logger.log("Stopped announcing on the local network");
    }
  }
}
