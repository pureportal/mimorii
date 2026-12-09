import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../common/audit.service.js";
import { isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type { PlatformUser, PlatformUserStatus } from "../contract/admin.js";
import { DatabaseService } from "../database/database.service.js";
import { IdentityService } from "../identity/identity.service.js";

interface AdminUserRow {
  id: string;
  email: string | null;
  name: string;
  is_global_admin: boolean;
  status: "active" | "disabled" | "deleted";
  last_signed_in_at: string | null;
  two_factor: boolean;
  team_count: number;
  api_token_count: number;
  created_at: string;
  updated_at: string;
}

interface AccessRow {
  id: string;
  is_global_admin: boolean;
  status: "active" | "disabled" | "deleted";
}

interface AccessChange {
  isGlobalAdmin: boolean;
  disabled: boolean;
  expectedIsGlobalAdmin: boolean;
  expectedDisabled: boolean;
}

const userSelect = `SELECT u.id, u.email, u.name, u.is_global_admin, u.status, u.created_at, u.updated_at,
  (SELECT MAX(s.created_at) FROM auth_sessions s WHERE s.user_id = u.id) AS last_signed_in_at,
  (EXISTS (SELECT 1 FROM auth_totp tf WHERE tf.user_id = u.id AND tf.confirmed_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM auth_passkeys pk WHERE pk.user_id = u.id)) AS two_factor,
  COUNT(DISTINCT tm.team_id) AS team_count,
  COUNT(DISTINCT at.id) AS api_token_count
  FROM users u
  LEFT JOIN team_members tm ON tm.user_id = u.id
  LEFT JOIN access_tokens at ON at.user_id = u.id::text
    AND at.revoked_at IS NULL AND at.expires_at > CURRENT_TIMESTAMP`;

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly identity: IdentityService
  ) {}

  async list(options: {
    search: string | undefined;
    status: PlatformUserStatus;
    limit: number;
    offset: number;
  }): Promise<{ items: PlatformUser[]; total: number }> {
    const { search, status, limit, offset } = options;
    const clauses: string[] = [];
    const parameters: Array<string | number> = [];
    if (search) {
      clauses.push("(u.name ILIKE ? OR u.email ILIKE ?)");
      parameters.push(`%${search}%`, `%${search}%`);
    }
    if (status === "enabled") clauses.push("u.status = 'active'");
    if (status === "disabled") clauses.push("u.status = 'disabled'");
    if (status === "administrators") clauses.push("u.is_global_admin = TRUE");
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const total = (await this.database.get<{ count: number }>(
      `SELECT COUNT(*) AS count FROM users u ${where}`,
      ...parameters
    ))!.count;
    const rows = await this.database.all<AdminUserRow>(
      `${userSelect} ${where}
       GROUP BY u.id
       ORDER BY LOWER(u.name), LOWER(u.email), u.id
       LIMIT ? OFFSET ?`,
      ...parameters,
      limit,
      offset
    );
    return { items: rows.map((row) => this.map(row)), total };
  }

  async updateAccess(
    actorId: string,
    targetId: string,
    input: AccessChange
  ): Promise<PlatformUser> {
    await this.database.transaction(async () => {
      await this.database.get(
        "SELECT pg_advisory_xact_lock(hashtext(?))",
        "mimorii:global-admin-access"
      );
      const target = await this.database.get<AccessRow>(
        "SELECT id, is_global_admin, status FROM users WHERE id = ? FOR UPDATE",
        targetId
      );
      if (!target) throw new NotFoundException("User not found");
      const disabled = target.status !== "active";
      if (
        target.is_global_admin !== input.expectedIsGlobalAdmin ||
        disabled !== input.expectedDisabled
      ) {
        throw new ConflictException("Account access changed; reload and try again");
      }
      if (target.is_global_admin === input.isGlobalAdmin && disabled === input.disabled) {
        throw new BadRequestException("Account access is unchanged");
      }
      if (target.id === actorId && (!input.isGlobalAdmin || input.disabled)) {
        throw new ForbiddenException("You cannot remove your own administrator access");
      }
      if (
        target.is_global_admin &&
        !disabled &&
        (!input.isGlobalAdmin || input.disabled) &&
        (await this.activeAdministratorCount()) === 1
      ) {
        throw new BadRequestException("At least one enabled Global Administrator is required");
      }
      const now = new Date().toISOString();
      await this.database.run(
        "UPDATE users SET is_global_admin = ?, status = ?, updated_at = ? WHERE id = ?",
        input.isGlobalAdmin,
        input.disabled ? "disabled" : "active",
        now,
        target.id
      );
      await this.audit.record({
        userId: actorId,
        action: "global_admin.user_access_updated",
        subjectType: "user",
        subjectId: targetId,
        metadata: { isGlobalAdmin: input.isGlobalAdmin, disabled: input.disabled },
      });
    });
    await this.identity.revokeSessions(
      targetId,
      input.disabled ? "account_disabled" : "role_changed"
    );
    return this.get(targetId);
  }

  async revokeSessions(actorId: string, targetId: string): Promise<void> {
    const target = await this.database.get<{ id: string }>(
      "SELECT id FROM users WHERE id = ?",
      targetId
    );
    if (!target) throw new NotFoundException("User not found");
    await this.identity.revokeSessions(targetId, "administrator");
    await this.audit.record({
      userId: actorId,
      action: "global_admin.user_sessions_revoked",
      subjectType: "user",
      subjectId: targetId,
    });
  }

  private async get(id: string): Promise<PlatformUser> {
    const row = await this.database.get<AdminUserRow>(
      `${userSelect} WHERE u.id = ? GROUP BY u.id`,
      id
    );
    if (!row) throw new NotFoundException("User not found");
    return this.map(row);
  }

  private async activeAdministratorCount(): Promise<number> {
    return (await this.database.get<{ count: number }>(
      `SELECT COUNT(*) AS count FROM users
         WHERE is_global_admin = TRUE AND status = 'active'`
    ))!.count;
  }

  private map(row: AdminUserRow): PlatformUser {
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      isGlobalAdmin: row.is_global_admin,
      disabled: row.status !== "active",
      lastSignedInAt: isoTimestampOrNull(row.last_signed_in_at),
      twoFactor: row.two_factor,
      teamCount: row.team_count,
      apiTokenCount: row.api_token_count,
      createdAt: isoTimestamp(row.created_at),
      updatedAt: isoTimestamp(row.updated_at),
    };
  }
}
