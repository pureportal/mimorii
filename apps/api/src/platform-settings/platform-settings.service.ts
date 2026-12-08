import { ConflictException, Injectable } from "@nestjs/common";
import { AuditService } from "../common/audit.service.js";
import { isoTimestamp } from "../common/entity-links.js";
import type { PlatformSettings } from "../contract/admin.js";
import { DatabaseService } from "../database/database.service.js";

interface PlatformSettingsRow {
  registration_enabled: boolean;
  revision: number;
  updated_at: string;
}

@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService
  ) {}

  async get(): Promise<PlatformSettings> {
    const row = await this.database.get<PlatformSettingsRow>(
      "SELECT * FROM platform_settings WHERE id = 1"
    );
    if (!row) throw new Error("Platform settings are unavailable");
    return this.map(row);
  }

  async registrationEnabled(): Promise<boolean> {
    return (await this.get()).registrationEnabled;
  }

  async update(
    actorId: string,
    input: {
      registrationEnabled: boolean;
      expectedRevision: number;
    }
  ): Promise<PlatformSettings> {
    const updatedAt = new Date().toISOString();
    let settings: PlatformSettings | undefined;
    await this.database.transaction(async () => {
      const result = await this.database.run(
        `UPDATE platform_settings SET registration_enabled = ?,
         revision = revision + 1, updated_by = ?, updated_at = ?
         WHERE id = 1 AND revision = ?`,
        input.registrationEnabled,
        actorId,
        updatedAt,
        input.expectedRevision
      );
      if (result.changes === 0) {
        throw new ConflictException("Settings changed; reload and try again");
      }
      settings = await this.get();
      await this.audit.record({
        userId: actorId,
        action: "platform.settings_updated",
        subjectType: "platform_settings",
        metadata: {
          registrationEnabled: settings.registrationEnabled,
        },
      });
    });
    return settings!;
  }

  private map(row: PlatformSettingsRow): PlatformSettings {
    return {
      registrationEnabled: row.registration_enabled,
      revision: row.revision,
      updatedAt: isoTimestamp(row.updated_at),
    };
  }
}
