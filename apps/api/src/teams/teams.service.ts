import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { TeamRole } from "@mimorii/contracts";
import { randomUUID } from "node:crypto";
import { BillingService } from "../billing/billing.service.js";
import { AuditService } from "../common/audit.service.js";
import { createSecret, hashSecret } from "../common/crypto.js";
import { entityLinks, isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type { Team, TeamInvitation, TeamMember } from "../contract/teams.js";
import { DatabaseService } from "../database/database.service.js";
import { createDefaultNotificationPolicy } from "../notifications/default-notification-policy.js";
import { TeamAccessService } from "./team-access.service.js";
import { TeamLogosService } from "./team-logos.service.js";

type InvitableRole = Exclude<TeamRole, "owner">;

interface Paging<TCursor> {
  limit: number;
  after?: TCursor | null;
}

interface TeamRow {
  id: string;
  name: string;
  role: TeamRole;
  logo_updated_at: string | null;
  logs_enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface MemberRow {
  id: string;
  email: string;
  name: string;
  role: TeamRole;
  joined_at: string;
}

interface InviteRow {
  id: string;
  team_id: string;
  email: string;
  role: InvitableRole;
  expires_at: string;
  created_at: string;
}

const TEAM_QUERY = `SELECT t.id, t.name, m.role, logo.updated_at AS logo_updated_at,
  COALESCE(logs.enabled, FALSE) AS logs_enabled, t.created_at, t.updated_at
  FROM teams t JOIN team_members m ON m.team_id = t.id
  LEFT JOIN team_logos logo ON logo.team_id = t.id
  LEFT JOIN team_log_settings logs ON logs.team_id = t.id`;

const MEMBER_QUERY = `SELECT u.id, u.email, u.name, m.role, m.joined_at
  FROM team_members m JOIN users u ON u.id = m.user_id`;

@Injectable()
export class TeamsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly access: TeamAccessService,
    private readonly audit: AuditService,
    private readonly logos: TeamLogosService,
    private readonly billing: BillingService
  ) {}

  async list(
    userId: string,
    { limit, after }: Paging<{ title: string; id: string }>
  ): Promise<Team[]> {
    const teams = await this.database.all<TeamRow>(
      `${TEAM_QUERY} WHERE m.user_id = ?
         ${after ? "AND (LOWER(t.name), t.id) > (LOWER(?), ?)" : ""}
         ORDER BY LOWER(t.name), t.id LIMIT ?`,
      userId,
      ...(after ? [after.title, after.id] : []),
      limit
    );
    return this.access.limitToApiTokenScope(teams.map((team) => this.mapTeam(team)));
  }

  async create(userId: string, input: { title: string }): Promise<Team> {
    const teams = (await this.database.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM teams"
    ))!.count;
    await this.billing.requireCapacity("teams.count", "teams.multiple", teams);
    const id = randomUUID();
    const now = new Date().toISOString();
    await this.database.transaction(async () => {
      await this.database.run(
        `INSERT INTO teams (id, name, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        id,
        input.title.trim(),
        userId,
        now,
        now
      );
      await this.database.run(
        "INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)",
        id,
        userId,
        now
      );
      await createDefaultNotificationPolicy(this.database, userId, id, now);
    });
    await this.audit.record({
      teamId: id,
      userId,
      action: "team.created",
      subjectType: "team",
      subjectId: id,
    });
    return this.get(userId, id);
  }

  async update(userId: string, teamId: string, input: { title: string }): Promise<Team> {
    await this.access.require(userId, teamId, "admin");
    await this.database.run(
      "UPDATE teams SET name = ?, updated_at = ? WHERE id = ?",
      input.title.trim(),
      new Date().toISOString(),
      teamId
    );
    await this.audit.record({
      teamId,
      userId,
      action: "team.updated",
      subjectType: "team",
      subjectId: teamId,
    });
    return this.get(userId, teamId);
  }

  async replaceLogo(userId: string, teamId: string, input: Buffer): Promise<string> {
    await this.access.require(userId, teamId, "admin");
    const logoUpdatedAt = await this.logos.store(teamId, await this.logos.prepare(input));
    await this.audit.record({
      teamId,
      userId,
      action: "team.logo_updated",
      subjectType: "team",
      subjectId: teamId,
    });
    return isoTimestamp(logoUpdatedAt);
  }

  async remove(userId: string, teamId: string): Promise<void> {
    await this.access.require(userId, teamId, "owner");
    await this.database.run("DELETE FROM teams WHERE id = ?", teamId);
  }

  async members(
    userId: string,
    teamId: string,
    { limit, after }: Paging<{ name: string; id: string }>
  ): Promise<TeamMember[]> {
    await this.access.require(userId, teamId, "viewer");
    const members = await this.database.all<MemberRow>(
      `${MEMBER_QUERY} WHERE m.team_id = ?
         ${after ? "AND (LOWER(u.name), u.id) > (LOWER(?), ?)" : ""}
         ORDER BY LOWER(u.name), u.id LIMIT ?`,
      teamId,
      ...(after ? [after.name, after.id] : []),
      limit
    );
    return members.map(mapMember);
  }

  async invitations(
    userId: string,
    teamId: string,
    { limit, after }: Paging<{ createdAt: string; id: string }>
  ): Promise<TeamInvitation[]> {
    await this.access.require(userId, teamId, "admin");
    const invites = await this.database.all<InviteRow>(
      `SELECT * FROM team_invites WHERE team_id = ?
         ${after ? "AND (created_at, id) < (?, ?)" : ""}
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      teamId,
      ...(after ? [after.createdAt, after.id] : []),
      limit
    );
    return invites.map(mapInvitation);
  }

  async invite(
    userId: string,
    teamId: string,
    input: { email: string; role: InvitableRole }
  ): Promise<TeamInvitation & { token: string }> {
    await this.access.require(userId, teamId, "admin");
    const email = input.email.trim().toLowerCase();
    const member = await this.database.get(
      `SELECT 1 FROM team_members m JOIN users u ON u.id = m.user_id
       WHERE m.team_id = ? AND u.email = ?`,
      teamId,
      email
    );
    if (member) throw new ConflictException("This user is already a member");

    const token = createSecret("mim_invite");
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await this.database.transaction(async () => {
      await this.database.run(
        "DELETE FROM team_invites WHERE team_id = ? AND email = ?",
        teamId,
        email
      );
      await this.database.run(
        `INSERT INTO team_invites
         (id, team_id, email, role, token_hash, invited_by, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        teamId,
        email,
        input.role,
        hashSecret(token),
        userId,
        expiresAt,
        createdAt
      );
    });
    await this.audit.record({
      teamId,
      userId,
      action: "team.member_invited",
      subjectType: "invite",
      subjectId: id,
      metadata: { role: input.role },
    });
    return { id, email, role: input.role, status: "pending", expiresAt, createdAt, token };
  }

  async revokeInvitation(userId: string, teamId: string, id: string): Promise<void> {
    await this.access.require(userId, teamId, "admin");
    const result = await this.database.run(
      "DELETE FROM team_invites WHERE id = ? AND team_id = ?",
      id,
      teamId
    );
    if (result.changes === 0) throw new NotFoundException("Invitation not found");
    await this.audit.record({
      teamId,
      userId,
      action: "team.invitation_revoked",
      subjectType: "invite",
      subjectId: id,
    });
  }

  async accept(userId: string, token: string): Promise<Team> {
    const invite = await this.database.get<InviteRow>(
      "SELECT * FROM team_invites WHERE token_hash = ?",
      hashSecret(token)
    );
    if (!invite) throw new NotFoundException("Invitation not found");
    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      await this.database.run("DELETE FROM team_invites WHERE id = ?", invite.id);
      throw new BadRequestException("Invitation has expired");
    }
    const user = await this.database.get<{ email: string }>(
      "SELECT email FROM users WHERE id = ?",
      userId
    );
    if (!user || user.email.toLowerCase() !== invite.email.toLowerCase()) {
      throw new ForbiddenException("Invitation belongs to another email address");
    }

    const now = new Date().toISOString();
    await this.database.transaction(async () => {
      await this.database.run(
        `INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(team_id, user_id) DO UPDATE SET role = excluded.role`,
        invite.team_id,
        userId,
        invite.role,
        now
      );
      await this.database.run("DELETE FROM team_invites WHERE id = ?", invite.id);
    });
    await this.audit.record({
      teamId: invite.team_id,
      userId,
      action: "team.invitation_accepted",
      subjectType: "invite",
      subjectId: invite.id,
    });
    return this.get(userId, invite.team_id);
  }

  async updateRole(
    actorId: string,
    teamId: string,
    memberId: string,
    input: { role: TeamRole }
  ): Promise<TeamMember> {
    await this.database.transaction(async () => {
      await this.lockTeam(teamId);
      const actor = await this.access.require(actorId, teamId, "admin");
      const member = await this.database.get<{ role: TeamRole }>(
        "SELECT role FROM team_members WHERE team_id = ? AND user_id = ?",
        teamId,
        memberId
      );
      if (!member) throw new NotFoundException("Member not found");
      if ((member.role === "owner" || input.role === "owner") && actor.role !== "owner") {
        throw new ForbiddenException("Only owners can change ownership");
      }
      if (
        member.role === "owner" &&
        input.role !== "owner" &&
        (await this.ownerCount(teamId)) === 1
      ) {
        throw new BadRequestException("A team needs at least one owner");
      }
      await this.database.run(
        "UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?",
        input.role,
        teamId,
        memberId
      );
    });
    await this.audit.record({
      teamId,
      userId: actorId,
      action: "team.member_role_updated",
      subjectType: "user",
      subjectId: memberId,
      metadata: { role: input.role },
    });
    const member = await this.database.get<MemberRow>(
      `${MEMBER_QUERY} WHERE m.team_id = ? AND m.user_id = ?`,
      teamId,
      memberId
    );
    return mapMember(member!);
  }

  async removeMember(actorId: string, teamId: string, memberId: string): Promise<void> {
    await this.database.transaction(async () => {
      await this.lockTeam(teamId);
      const actor = await this.access.require(
        actorId,
        teamId,
        actorId === memberId ? "viewer" : "admin"
      );
      const member = await this.database.get<{ role: TeamRole }>(
        "SELECT role FROM team_members WHERE team_id = ? AND user_id = ?",
        teamId,
        memberId
      );
      if (!member) throw new NotFoundException("Member not found");
      if (member.role === "owner" && (await this.ownerCount(teamId)) === 1) {
        throw new BadRequestException("A team needs at least one owner");
      }
      if (member.role === "owner" && actor.role !== "owner") {
        throw new ForbiddenException("Only owners can remove owners");
      }
      await this.database.run(
        "DELETE FROM team_members WHERE team_id = ? AND user_id = ?",
        teamId,
        memberId
      );
      await this.database.run(
        `DELETE FROM api_token_teams WHERE team_id = ?
         AND api_token_id IN (SELECT id FROM api_tokens WHERE user_id = ?)`,
        teamId,
        memberId
      );
    });
    await this.audit.record({
      teamId,
      userId: actorId,
      action: "team.member_removed",
      subjectType: "user",
      subjectId: memberId,
    });
  }

  private async get(userId: string, teamId: string): Promise<Team> {
    const row = await this.database.get<TeamRow>(
      `${TEAM_QUERY} WHERE t.id = ? AND m.user_id = ?`,
      teamId,
      userId
    );
    if (!row) throw new NotFoundException("Team not found");
    return this.mapTeam(row);
  }

  private mapTeam(team: TeamRow): Team {
    return {
      id: team.id,
      ...entityLinks("team", team.id),
      title: team.name,
      createdAt: isoTimestamp(team.created_at),
      updatedAt: isoTimestamp(team.updated_at),
      role: team.role,
      logoUpdatedAt: isoTimestampOrNull(team.logo_updated_at),
      logsEnabled: team.logs_enabled,
    };
  }

  private async ownerCount(teamId: string): Promise<number> {
    return (await this.database.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM team_members WHERE team_id = ? AND role = 'owner'",
      teamId
    ))!.count;
  }

  private async lockTeam(teamId: string): Promise<void> {
    const team = await this.database.get("SELECT id FROM teams WHERE id = ? FOR UPDATE", teamId);
    if (!team) throw new NotFoundException("Team not found");
  }
}

function mapMember(member: MemberRow): TeamMember {
  return {
    id: member.id,
    email: member.email,
    name: member.name,
    role: member.role,
    joinedAt: isoTimestamp(member.joined_at),
  };
}

function mapInvitation(invite: InviteRow): TeamInvitation {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    status: new Date(invite.expires_at).getTime() <= Date.now() ? "expired" : "pending",
    expiresAt: isoTimestamp(invite.expires_at),
    createdAt: isoTimestamp(invite.created_at),
  };
}
