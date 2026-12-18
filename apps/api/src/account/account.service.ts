import { Injectable, NotFoundException } from "@nestjs/common";
import { AuditService } from "../common/audit.service.js";
import { isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type { User } from "../contract/account.js";
import type { Team } from "../contract/teams.js";
import { DatabaseService } from "../database/database.service.js";
import { KitService } from "../pureportal/kit.service.js";
import { TEAM_QUERY, toApiTeam, type TeamRow } from "../teams/team-rows.js";

interface UserProfileRow {
  id: string;
  email: string | null;
  name: string;
  is_global_admin: boolean;
  created_at: string;
  acknowledged_tour_ids: string;
}

export interface PersonalDataExport {
  exportedAt: string;
  profile: { name: string; email: string | null; createdAt: string };
  legalAcceptances: Array<{ document: string; version: string; acceptedAt: string }>;
  signIn: {
    password: boolean;
    authenticatorApp: boolean;
    passkeys: Array<{ name: string; createdAt: string; lastUsedAt: string | null }>;
    identities: Array<{ provider: string; email: string | null; createdAt: string }>;
    sessions: Array<{
      createdAt: string;
      lastSeenAt: string;
      ip: string | null;
      userAgent: string | null;
    }>;
    appSignIns: Array<{ name: string; createdAt: string; lastUsedAt: string | null }>;
  };
  teams: Array<{ name: string; role: string; joinedAt: string }>;
  connectedApps: Array<{
    kind: "oauth" | "personal_access_token";
    name: string;
    scopes: string[];
    createdAt: string;
    lastUsedAt: string | null;
    expiresAt: string | null;
  }>;
  notificationDevices: Array<{ platform: string; status: string; lastSeenAt: string }>;
  activity: Array<{ action: string; subject: string; at: string }>;
}

@Injectable()
export class AccountService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly kit: KitService
  ) {}

  async current(userId: string): Promise<{ user: User; teams: Team[] }> {
    return { user: await this.user(userId), teams: await this.teams(userId) };
  }

  async updateProfile(userId: string, input: { name: string }): Promise<User> {
    await this.database.run(
      "UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?",
      input.name.trim(),
      new Date().toISOString(),
      userId
    );
    await this.audit.record({
      userId,
      action: "account.profile_updated",
      subjectType: "user",
      subjectId: userId,
    });
    return this.user(userId);
  }

  async acknowledgeTour(userId: string, tourId: string): Promise<User> {
    await this.database.run(
      `UPDATE users
       SET acknowledged_tour_ids = acknowledged_tour_ids || jsonb_build_array(CAST(? AS TEXT)),
           updated_at = ?
       WHERE id = ?
       AND NOT acknowledged_tour_ids @> jsonb_build_array(CAST(? AS TEXT))`,
      tourId,
      new Date().toISOString(),
      userId,
      tourId
    );
    return this.user(userId);
  }

  async export(userId: string): Promise<PersonalDataExport> {
    const [
      profile,
      legal,
      password,
      totp,
      passkeys,
      identities,
      sessions,
      appSignIns,
      teams,
      connectedApps,
      devices,
      activity,
    ] = await Promise.all([
      this.database.get<{ name: string; email: string | null; created_at: string }>(
        "SELECT name, email, created_at FROM users WHERE id = ?",
        userId
      ),
      this.database.all<{ document: string; version: string; accepted_at: string }>(
        `SELECT document, version, accepted_at FROM auth_legal_acceptances
         WHERE user_id = ? ORDER BY accepted_at`,
        userId
      ),
      this.database.get("SELECT 1 FROM auth_passwords WHERE user_id = ?", userId),
      this.database.get(
        "SELECT 1 FROM auth_totp WHERE user_id = ? AND confirmed_at IS NOT NULL",
        userId
      ),
      this.database.all<{ name: string; created_at: string; last_used_at: string | null }>(
        "SELECT name, created_at, last_used_at FROM auth_passkeys WHERE user_id = ? ORDER BY created_at",
        userId
      ),
      this.database.all<{ provider: string; email: string | null; created_at: string }>(
        "SELECT provider, email, created_at FROM auth_identities WHERE user_id = ? ORDER BY created_at",
        userId
      ),
      this.database.all<{
        created_at: string;
        last_seen_at: string;
        ip: string | null;
        user_agent: string | null;
      }>(
        `SELECT created_at, last_seen_at, ip, user_agent FROM auth_sessions
         WHERE user_id = ? AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP
         ORDER BY created_at`,
        userId
      ),
      this.kit.authorizationServer.appSignIns(userId),
      this.database.all<{ name: string; role: string; joined_at: string }>(
        `SELECT t.name, tm.role, tm.joined_at FROM team_members tm
         JOIN teams t ON t.id = tm.team_id WHERE tm.user_id = ? ORDER BY tm.joined_at`,
        userId
      ),
      this.kit.authorizationServer.connectedApps(userId),
      this.database.all<{ platform: string; status: string; last_seen_at: string }>(
        `SELECT platform, status, last_seen_at FROM notification_endpoints
         WHERE user_id = ? ORDER BY last_seen_at`,
        userId
      ),
      this.database.all<{ action: string; subject_type: string; created_at: string }>(
        `SELECT action, subject_type, created_at FROM audit_events
         WHERE user_id = ? ORDER BY created_at DESC LIMIT 5000`,
        userId
      ),
    ]);
    if (!profile) throw new NotFoundException("Account no longer exists");
    return {
      exportedAt: new Date().toISOString(),
      profile: {
        name: profile.name,
        email: profile.email,
        createdAt: isoTimestamp(profile.created_at),
      },
      legalAcceptances: legal.map((acceptance) => ({
        document: acceptance.document,
        version: acceptance.version,
        acceptedAt: isoTimestamp(acceptance.accepted_at),
      })),
      signIn: {
        password: password !== undefined,
        authenticatorApp: totp !== undefined,
        passkeys: passkeys.map((passkey) => ({
          name: passkey.name,
          createdAt: isoTimestamp(passkey.created_at),
          lastUsedAt: isoTimestampOrNull(passkey.last_used_at),
        })),
        identities: identities.map((identity) => ({
          provider: identity.provider,
          email: identity.email,
          createdAt: isoTimestamp(identity.created_at),
        })),
        sessions: sessions.map((session) => ({
          createdAt: isoTimestamp(session.created_at),
          lastSeenAt: isoTimestamp(session.last_seen_at),
          ip: session.ip,
          userAgent: session.user_agent,
        })),
        appSignIns: appSignIns.map((signIn) => ({
          name: signIn.name,
          createdAt: signIn.createdAt.toISOString(),
          lastUsedAt: signIn.lastUsedAt?.toISOString() ?? null,
        })),
      },
      teams: teams.map((team) => ({
        name: team.name,
        role: team.role,
        joinedAt: isoTimestamp(team.joined_at),
      })),
      connectedApps: connectedApps.map((app) => ({
        kind: app.kind,
        name: app.name,
        scopes: app.scopes,
        createdAt: app.createdAt.toISOString(),
        lastUsedAt: app.lastUsedAt?.toISOString() ?? null,
        expiresAt: app.expiresAt?.toISOString() ?? null,
      })),
      notificationDevices: devices.map((device) => ({
        platform: device.platform,
        status: device.status,
        lastSeenAt: isoTimestamp(device.last_seen_at),
      })),
      activity: activity.map((event) => ({
        action: event.action,
        subject: event.subject_type,
        at: isoTimestamp(event.created_at),
      })),
    };
  }

  private async teams(userId: string): Promise<Team[]> {
    const rows = await this.database.all<TeamRow>(
      `${TEAM_QUERY} WHERE m.user_id = ? ORDER BY LOWER(t.name), t.id`,
      userId
    );
    return rows.map(toApiTeam);
  }

  private async user(userId: string): Promise<User> {
    const profile = await this.database.get<UserProfileRow>(
      `SELECT id, email, name, is_global_admin, created_at,
         acknowledged_tour_ids::TEXT AS acknowledged_tour_ids
       FROM users WHERE id = ?`,
      userId
    );
    if (!profile) throw new NotFoundException("Account no longer exists");
    return {
      id: profile.id,
      email: profile.email,
      name: profile.name,
      isGlobalAdmin: profile.is_global_admin,
      acknowledgedTourIds: parseAcknowledgedTourIds(profile.acknowledged_tour_ids),
      createdAt: isoTimestamp(profile.created_at),
    };
  }
}

function parseAcknowledgedTourIds(value: string): string[] {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.some((tourId) => typeof tourId !== "string")) {
    throw new Error("Stored tour acknowledgements are invalid");
  }
  return parsed as string[];
}
