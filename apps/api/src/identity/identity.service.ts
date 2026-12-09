import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { Auth, AuthUser } from "@pureportal/auth";
import { randomUUID } from "node:crypto";
import { BillingService } from "../billing/billing.service.js";
import { AuditService } from "../common/audit.service.js";
import { MailService } from "../common/mail.service.js";
import { publicBaseUrl } from "../common/public-url.js";
import { DatabaseInitService } from "../database/database-init.service.js";
import { DatabaseService } from "../database/database.service.js";
import { createDefaultNotificationPolicy } from "../notifications/default-notification-policy.js";
import { PlatformSettingsService } from "../platform-settings/platform-settings.service.js";
import { KitService } from "../pureportal/kit.service.js";
import { createMimoriiAuth } from "./mimorii-auth.js";

const GRANT_REVOKING_REASONS: ReadonlySet<string> = new Set([
  "password_changed",
  "recovery",
  "factors_reset",
  "mfa_enabled",
  "email_changed",
  "email_change_undone",
  "account_disabled",
  "administrator",
]);

interface OwnedTeamRow {
  id: string;
  name: string;
  members: number;
  owners: number;
}

@Injectable()
export class IdentityService implements OnApplicationBootstrap {
  readonly auth: Auth;
  private readonly logger = new Logger("Identity");

  constructor(
    private readonly kit: KitService,
    private readonly database: DatabaseService,
    private readonly databaseInit: DatabaseInitService,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
    private readonly settings: PlatformSettingsService,
    mail: MailService
  ) {
    this.auth = createMimoriiAuth({
      pool: kit.pool,
      mailer: mail.available()
        ? { send: (message) => mail.send(message.to, message.subject, message.text, message.html) }
        : null,
      registrationOpen: false,
      hooks: {
        userCreated: (user) => this.provision(user),
        ownerCreated: (user) => this.makeGlobalAdmin(user.id),
        userDeleting: (user) => this.prepareDeletion(user),
        sessionsRevoked: async ({ userId, reason }) => {
          if (GRANT_REVOKING_REASONS.has(reason)) {
            await this.kit.authorizationServer.revokeUser(userId);
          }
        },
        anomalyDetected: async (signal) => {
          this.logger.warn(`Sign-in anomaly ${JSON.stringify(signal)}`);
        },
      },
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.databaseInit.waitUntilReady();
    this.setRegistration(await this.settings.registrationEnabled());
    const token = await this.auth.issueSetupToken();
    if (token) {
      this.logger.log(
        `No account exists yet. Open ${publicBaseUrl()}/setup and enter the setup token ${token}`
      );
    }
  }

  setRegistration(enabled: boolean): void {
    this.auth.context.registration = enabled ? "open" : "closed";
  }

  async revokeSessions(
    userId: string,
    reason: "administrator" | "account_disabled" | "role_changed"
  ) {
    await this.auth.revokeUserSessions(userId, reason);
  }

  private async provision(user: AuthUser): Promise<void> {
    const now = new Date().toISOString();
    const teamId = randomUUID();
    const name = user.displayName ?? user.email?.split("@")[0] ?? "My";
    const teamCreated = await this.database.transaction(async () => {
      const teams = (await this.database.get<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM teams"
      ))!.count;
      if (!(await this.billing.withinLimit("teams.count", teams))) return false;
      await this.database.run(
        `INSERT INTO teams (id, name, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        teamId,
        `${name}'s team`,
        user.id,
        now,
        now
      );
      await this.database.run(
        "INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)",
        teamId,
        user.id,
        now
      );
      await createDefaultNotificationPolicy(this.database, user.id, teamId, now);
      return true;
    });
    await this.audit.record({
      ...(teamCreated ? { teamId } : {}),
      userId: user.id,
      action: "account.registered",
      subjectType: "user",
      subjectId: user.id,
    });
  }

  private async makeGlobalAdmin(userId: string): Promise<void> {
    await this.database.run(
      "UPDATE users SET is_global_admin = TRUE, updated_at = ? WHERE id = ?",
      new Date().toISOString(),
      userId
    );
  }

  private async prepareDeletion(user: AuthUser): Promise<{ blockedBy: string } | undefined> {
    const administrator = await this.database.get<{ is_global_admin: boolean }>(
      "SELECT is_global_admin FROM users WHERE id = ?",
      user.id
    );
    if (administrator?.is_global_admin) {
      const others = await this.database.get<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM users
         WHERE is_global_admin = TRUE AND status = 'active' AND id != ?`,
        user.id
      );
      if (!others?.count) return { blockedBy: "Make another user a platform administrator first." };
    }
    const ownedTeams = await this.database.all<OwnedTeamRow>(
      `SELECT t.id, t.name,
         (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id) AS members,
         (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id AND m.role = 'owner') AS owners
       FROM teams t JOIN team_members tm ON tm.team_id = t.id
       WHERE tm.user_id = ? AND tm.role = 'owner'`,
      user.id
    );
    const sharedTeam = ownedTeams.find((team) => team.owners === 1 && team.members > 1);
    if (sharedTeam)
      return { blockedBy: `Make another member an owner of ${sharedTeam.name} first.` };
    const soloTeamIds = ownedTeams.filter((team) => team.members === 1).map((team) => team.id);
    await this.database.transaction(async () => {
      await this.database.run(
        "DELETE FROM teams WHERE id IN (SELECT jsonb_array_elements_text(?::jsonb))",
        JSON.stringify(soloTeamIds)
      );
      if (user.email) {
        await this.database.run(
          "DELETE FROM team_invites WHERE LOWER(email) = LOWER(?)",
          user.email
        );
      }
    });
    await this.kit.authorizationServer.revokeUser(user.id);
    return undefined;
  }
}
