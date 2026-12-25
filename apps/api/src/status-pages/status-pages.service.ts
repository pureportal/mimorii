import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { BillingService } from "../billing/billing.service.js";
import { AuditService } from "../common/audit.service.js";
import { MONITOR_OBSERVATIONS_CTE } from "../common/monitor-observations.js";
import { ResourceHealthService } from "../common/resource-health.service.js";
import { createSecret, hashSecret, verifySignedReference } from "../common/crypto.js";
import { entityLinks, isoTimestamp, isoTimestampOrNull } from "../common/entity-links.js";
import type {
  PublicStatusPage,
  StatusPage,
  StatusPageInput,
  StatusPageSubscriber,
} from "../contract/status-pages.js";
import { DatabaseService } from "../database/database.service.js";
import { IncidentsService } from "../incidents/incidents.service.js";
import { MaintenanceService } from "../maintenance/maintenance.service.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { MailService } from "../mail/mail.service.js";
import { publicBaseUrl } from "../common/public-url.js";

const confirmationResendIntervalMs = 5 * 60_000;

interface StatusPageRow {
  id: string;
  team_id: string;
  name: string;
  slug: string;
  published: number;
  show_uptime: number;
  description: string;
  accent_color: string | null;
  website_url: string | null;
  show_logo: number;
  has_logo: boolean;
  created_at: string;
  updated_at: string;
  subscriber_count: number;
}

interface ComponentRow {
  id: string;
  name: string;
  uptime_30d: number | null;
}

@Injectable()
export class StatusPagesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly access: TeamAccessService,
    private readonly incidents: IncidentsService,
    private readonly maintenance: MaintenanceService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly health: ResourceHealthService,
    private readonly billing: BillingService
  ) {}

  async list(userId: string, teamId: string): Promise<StatusPage[]> {
    await this.access.require(userId, teamId, "viewer");
    const rows = await this.rows("sp.team_id = ?", teamId);
    return Promise.all(rows.map((row) => this.map(row)));
  }

  async create(userId: string, teamId: string, input: StatusPageInput): Promise<StatusPage> {
    await this.access.require(userId, teamId, "admin");
    const existing = (await this.database.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM status_pages WHERE team_id = ?",
      teamId
    ))!.count;
    await this.billing.requireCapacity("statuspages.count", "statuspages.unlimited", existing);
    await this.requireBranding(input, null);
    const resourceIds = await this.validateResources(teamId, input.resourceIds);
    const id = randomUUID();
    const now = new Date().toISOString();
    await this.database.transaction(async () => {
      await this.database.run(
        `INSERT INTO status_pages
         (id, team_id, name, slug, published, show_uptime, description, accent_color, website_url,
          show_logo, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        teamId,
        input.title.trim(),
        input.slug.toLowerCase(),
        input.published ? 1 : 0,
        input.showUptime === false ? 0 : 1,
        input.description?.trim() ?? "",
        input.accentColor ?? null,
        input.websiteUrl ?? null,
        input.showLogo ? 1 : 0,
        userId,
        now,
        now
      );
      await this.replaceResources(id, resourceIds);
    });
    await this.audit.record({
      teamId,
      userId,
      action: "status_page.created",
      subjectType: "status_page",
      subjectId: id,
    });
    return this.requireSummary(teamId, id);
  }

  async update(
    userId: string,
    teamId: string,
    id: string,
    input: Partial<StatusPageInput>
  ): Promise<StatusPage> {
    await this.access.require(userId, teamId, "admin");
    const current = await this.requireRow(teamId, id);
    await this.requireBranding(input, current);
    const resourceIds = input.resourceIds
      ? await this.validateResources(teamId, input.resourceIds)
      : await this.resourceIds(id);
    await this.database.transaction(async () => {
      await this.database.run(
        `UPDATE status_pages SET name = ?, slug = ?, published = ?, show_uptime = ?,
         description = ?, accent_color = ?, website_url = ?, show_logo = ?, updated_at = ?
         WHERE id = ? AND team_id = ?`,
        input.title?.trim() ?? current.name,
        input.slug?.toLowerCase() ?? current.slug,
        (input.published ?? Boolean(current.published)) ? 1 : 0,
        (input.showUptime ?? Boolean(current.show_uptime)) ? 1 : 0,
        input.description?.trim() ?? current.description,
        input.accentColor === undefined ? current.accent_color : input.accentColor,
        input.websiteUrl === undefined ? current.website_url : input.websiteUrl,
        (input.showLogo ?? Boolean(current.show_logo)) ? 1 : 0,
        new Date().toISOString(),
        id,
        teamId
      );
      await this.replaceResources(id, resourceIds);
    });
    await this.audit.record({
      teamId,
      userId,
      action: "status_page.updated",
      subjectType: "status_page",
      subjectId: id,
    });
    return this.requireSummary(teamId, id);
  }

  async remove(userId: string, teamId: string, id: string): Promise<void> {
    await this.access.require(userId, teamId, "admin");
    const result = await this.database.run(
      "DELETE FROM status_pages WHERE id = ? AND team_id = ?",
      id,
      teamId
    );
    if (result.changes === 0) throw new NotFoundException("Status page not found");
    await this.audit.record({
      teamId,
      userId,
      action: "status_page.deleted",
      subjectType: "status_page",
      subjectId: id,
    });
  }

  async subscribers(userId: string, teamId: string, id: string): Promise<StatusPageSubscriber[]> {
    await this.access.require(userId, teamId, "admin");
    await this.requireRow(teamId, id);
    const subscribers = await this.database.all<{
      id: string;
      email: string;
      verified_at: string | null;
      created_at: string;
    }>(
      `SELECT id, email, verified_at, created_at
         FROM status_subscribers WHERE status_page_id = ? ORDER BY created_at DESC`,
      id
    );
    return subscribers.map((subscriber) => ({
      id: subscriber.id,
      email: subscriber.email,
      status: subscriber.verified_at ? "verified" : "pending",
      verifiedAt: isoTimestampOrNull(subscriber.verified_at),
      createdAt: isoTimestamp(subscriber.created_at),
    }));
  }

  async removeSubscriber(
    userId: string,
    teamId: string,
    pageId: string,
    id: string
  ): Promise<void> {
    await this.access.require(userId, teamId, "admin");
    await this.requireRow(teamId, pageId);
    const result = await this.database.run(
      "DELETE FROM status_subscribers WHERE id = ? AND status_page_id = ?",
      id,
      pageId
    );
    if (result.changes === 0) throw new NotFoundException("Subscriber not found");
    await this.audit.record({
      teamId,
      userId,
      action: "status_page.subscriber_removed",
      subjectType: "status_subscriber",
      subjectId: id,
      metadata: { statusPageId: pageId },
    });
  }

  async publicPage(id: string): Promise<PublicStatusPage> {
    const row = await this.publishedRow(id);
    const resourceIds = await this.resourceIds(row.id);
    const components = await this.components(row.id, row.team_id);
    const maintenance = await this.maintenance.visibleForResources(
      resourceIds,
      new Date(Date.now() + 30 * 86_400_000)
    );
    const activeMaintenanceIds = new Set(
      maintenance
        .filter((window) => window.status === "active")
        .flatMap((window) => window.resources.map((resource) => resource.id))
    );
    const resolvedSince = new Date(Date.now() - 14 * 86_400_000).toISOString();
    const publicComponents = components.map((component, index) => ({
      ...component,
      id: `component-${index + 1}`,
      status: activeMaintenanceIds.has(component.id) ? "maintenance" : component.status,
    }));
    const state = publicComponents.some((component) => component.status === "down")
      ? "outage"
      : publicComponents.some(
            (component) =>
              component.status === "critical" ||
              component.status === "warning" ||
              component.status === "degraded"
          )
        ? "degraded"
        : publicComponents.some((component) => component.status === "maintenance")
          ? "maintenance"
          : "operational";
    const lastCheck = (
      await this.database.get<{ updated_at: string | null }>(
        `SELECT MAX(updated_at) AS updated_at FROM (
         SELECT c.last_checked_at AS updated_at FROM checks c
         JOIN status_page_resources spr ON spr.resource_id = c.resource_id
         WHERE spr.status_page_id = ?
         UNION ALL
         SELECT hm.last_ping_at AS updated_at FROM heartbeat_monitors hm
         JOIN status_page_resources spr ON spr.resource_id = hm.resource_id
         WHERE spr.status_page_id = ?
       )`,
        row.id,
        row.id
      )
    )?.updated_at;
    const incidents = await this.incidents.forResources(resourceIds, resolvedSince);
    return {
      id: row.id,
      title: row.name,
      slug: row.slug,
      state,
      description: row.description,
      accentColor: row.accent_color,
      websiteUrl: row.website_url,
      logoUrl:
        row.show_logo && row.has_logo
          ? `${publicBaseUrl()}/api/public/status-pages/${row.id}/${encodeURIComponent(row.slug)}/logo`
          : null,
      showUptime: Boolean(row.show_uptime),
      subscriptionsEnabled: await this.mail.available(),
      components: publicComponents,
      incidents: incidents.map((incident) => ({
        id: incident.id,
        title: incident.title,
        impact: incident.impact,
        status: incident.status,
        startedAt: isoTimestamp(incident.startedAt),
        resolvedAt: isoTimestampOrNull(incident.resolvedAt),
        resources: incident.resources.map((resource) => resource.name),
        updates: incident.updates.map((update) => ({
          id: update.id,
          status: update.status,
          message: update.message,
          createdAt: isoTimestamp(update.createdAt),
        })),
      })),
      maintenance: maintenance.map((window) => ({
        id: window.id,
        title: window.title,
        startsAt: isoTimestamp(window.startsAt),
        endsAt: isoTimestamp(window.endsAt),
        recurrence: window.recurrence,
        status: window.status,
        nextStartsAt: isoTimestampOrNull(window.nextStartsAt),
        nextEndsAt: isoTimestampOrNull(window.nextEndsAt),
        resources: window.resources.map((resource) => resource.name),
      })),
      updatedAt: isoTimestamp(lastCheck ?? row.updated_at),
    };
  }

  async publicLogo(id: string): Promise<{ image_data: Buffer; updated_at: string }> {
    const logo = await this.database.get<{ image_data: Buffer; updated_at: string }>(
      `SELECT tl.image_data, tl.updated_at FROM status_pages sp
       JOIN team_logos tl ON tl.team_id = sp.team_id
       WHERE sp.id = ? AND sp.published = 1 AND sp.show_logo = 1`,
      id
    );
    if (!logo) throw new NotFoundException("Status page logo not found");
    return logo;
  }

  async subscribe(id: string, input: { email: string }): Promise<{ accepted: true }> {
    if (!(await this.mail.available())) {
      throw new BadRequestException("Email subscriptions are unavailable");
    }
    const page = await this.publishedRow(id);
    const email = input.email.trim().toLowerCase();
    const existing = await this.database.get<{
      id: string;
      verified_at: string | null;
      created_at: string;
    }>(
      "SELECT id, verified_at, created_at FROM status_subscribers WHERE status_page_id = ? AND email = ?",
      page.id,
      email
    );
    if (
      existing &&
      (existing.verified_at ||
        new Date(existing.created_at).getTime() > Date.now() - confirmationResendIntervalMs)
    ) {
      return { accepted: true };
    }
    const subscriberId = existing?.id ?? randomUUID();
    const token = createSecret("mim_status");
    const now = new Date().toISOString();
    const verificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1_000).toISOString();
    if (existing) {
      await this.database.run(
        `UPDATE status_subscribers SET token_hash = ?, verification_expires_at = ?, created_at = ?
         WHERE id = ?`,
        hashSecret(token),
        verificationExpiresAt,
        now,
        subscriberId
      );
    } else {
      await this.database.run(
        `INSERT INTO status_subscribers
         (id, status_page_id, email, token_hash, verification_expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        subscriberId,
        page.id,
        email,
        hashSecret(token),
        verificationExpiresAt,
        now
      );
    }
    const baseUrl = publicBaseUrl();
    await this.mail.send(
      email,
      `Confirm ${page.name} updates`,
      `${baseUrl}/status/${page.id}/${page.slug}?verify=${encodeURIComponent(token)}`
    );
    return { accepted: true };
  }

  async verify(token: string): Promise<{ verified: true }> {
    const result = await this.database.run(
      `UPDATE status_subscribers SET verified_at = ?, verification_expires_at = NULL, token_hash = NULL
       WHERE token_hash = ? AND verification_expires_at > CURRENT_TIMESTAMP`,
      new Date().toISOString(),
      hashSecret(token)
    );
    if (result.changes === 0) throw new NotFoundException("Subscription link is invalid");
    return { verified: true };
  }

  async unsubscribe(reference: string): Promise<{ unsubscribed: true }> {
    const id = verifySignedReference("status-unsubscribe", reference);
    if (!id) throw new NotFoundException("Unsubscribe link is invalid");
    const result = await this.database.run("DELETE FROM status_subscribers WHERE id = ?", id);
    if (result.changes === 0) throw new NotFoundException("Unsubscribe link is invalid");
    return { unsubscribed: true };
  }

  private rows(where: string, ...parameters: string[]): Promise<StatusPageRow[]> {
    return this.database.all<StatusPageRow>(
      `${this.selectSql()} WHERE ${where} GROUP BY sp.id ORDER BY LOWER(sp.name)`,
      ...parameters
    );
  }

  private selectSql(): string {
    return `SELECT sp.*, COUNT(DISTINCT CASE WHEN ss.verified_at IS NOT NULL
      THEN ss.id END) AS subscriber_count,
      EXISTS (SELECT 1 FROM team_logos tl WHERE tl.team_id = sp.team_id) AS has_logo
      FROM status_pages sp
      LEFT JOIN status_subscribers ss ON ss.status_page_id = sp.id`;
  }

  private async requireBranding(
    input: Partial<StatusPageInput>,
    current: StatusPageRow | null
  ): Promise<void> {
    const addsBranding =
      (Boolean(input.accentColor) && input.accentColor !== current?.accent_color) ||
      (Boolean(input.websiteUrl) && input.websiteUrl !== current?.website_url) ||
      (input.showLogo === true && !current?.show_logo);
    if (addsBranding) await this.billing.require("statuspages.unlimited");
  }

  private async publishedRow(id: string): Promise<StatusPageRow> {
    const row = await this.database.get<StatusPageRow>(
      `${this.selectSql()} WHERE sp.id = ? AND sp.published = 1 GROUP BY sp.id`,
      id
    );
    if (!row) throw new NotFoundException("This status page isn't published");
    return row;
  }

  private async requireRow(teamId: string, id: string): Promise<StatusPageRow> {
    const row = await this.database.get<StatusPageRow>(
      `${this.selectSql()} WHERE sp.team_id = ? AND sp.id = ? GROUP BY sp.id`,
      teamId,
      id
    );
    if (!row) throw new NotFoundException("Status page not found");
    return row;
  }

  private requireSummary(teamId: string, id: string): Promise<StatusPage> {
    return this.requireRow(teamId, id).then((row) => this.map(row));
  }

  private async validateResources(teamId: string, resourceIds: string[]): Promise<string[]> {
    const ids = [...new Set(resourceIds)];
    if (ids.length === 0) throw new BadRequestException("Select at least one resource");
    const placeholders = ids.map(() => "?").join(",");
    const count = (await this.database.get<{ count: number }>(
      `SELECT COUNT(*) AS count FROM resources WHERE team_id = ? AND id IN (${placeholders})`,
      teamId,
      ...ids
    ))!.count;
    if (count !== ids.length) throw new BadRequestException("A resource is unavailable");
    return ids;
  }

  private async replaceResources(pageId: string, resourceIds: string[]): Promise<void> {
    await this.database.run("DELETE FROM status_page_resources WHERE status_page_id = ?", pageId);
    for (const [index, resourceId] of resourceIds.entries()) {
      await this.database.run(
        `INSERT INTO status_page_resources (status_page_id, resource_id, display_order)
         VALUES (?, ?, ?)`,
        pageId,
        resourceId,
        index
      );
    }
  }

  private async resourceIds(pageId: string): Promise<string[]> {
    const rows = await this.database.all<{ resource_id: string }>(
      `SELECT resource_id FROM status_page_resources WHERE status_page_id = ?
         ORDER BY display_order`,
      pageId
    );
    return rows.map((row) => row.resource_id);
  }

  private async components(
    pageId: string,
    teamId: string
  ): Promise<PublicStatusPage["components"]> {
    const rows = await this.database.all<ComponentRow>(
      `${MONITOR_OBSERVATIONS_CTE} SELECT r.id, r.name,
       AVG(CASE WHEN o.status IS NULL THEN NULL WHEN o.status = 'down' THEN 0.0 ELSE 100.0 END) AS uptime_30d
       FROM status_page_resources spr JOIN resources r ON r.id = spr.resource_id
       LEFT JOIN observations o ON o.resource_id = r.id AND o.category = 'availability'
       AND o.observed_at >= ?
       WHERE spr.status_page_id = ? GROUP BY r.id, spr.display_order ORDER BY spr.display_order`,
      new Date(Date.now() - 30 * 86_400_000).toISOString(),
      pageId
    );
    const statuses = await this.health.forResources(
      teamId,
      rows.map((row) => row.id)
    );
    return Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        title: row.name,
        status: statuses.get(row.id) ?? "pending",
        uptime30d: row.uptime_30d,
        dailyUptime: await this.dailyUptime(row.id, 30),
      }))
    );
  }

  private async dailyUptime(resourceId: string, days: number) {
    const from = new Date();
    from.setUTCDate(from.getUTCDate() - days + 1);
    from.setUTCHours(0, 0, 0, 0);
    const rows = await this.database.all<{ date: string; uptime: number }>(
      `${MONITOR_OBSERVATIONS_CTE} SELECT TO_CHAR(observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
       AVG(CASE WHEN status = 'down' THEN 0.0 ELSE 100.0 END) AS uptime
       FROM observations WHERE resource_id = ? AND category = 'availability' AND observed_at >= ?
       GROUP BY TO_CHAR(observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
      resourceId,
      from.toISOString()
    );
    const byDate = new Map(rows.map((row) => [row.date, row.uptime]));
    return Array.from({ length: days }, (_, index) => {
      const date = new Date(from);
      date.setUTCDate(date.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      return { date: key, uptime: byDate.get(key) ?? null };
    });
  }

  private async map(row: StatusPageRow): Promise<StatusPage> {
    return {
      id: row.id,
      ...entityLinks("status_page", row.id),
      title: row.name,
      createdAt: isoTimestamp(row.created_at),
      updatedAt: isoTimestamp(row.updated_at),
      teamId: row.team_id,
      slug: row.slug,
      publicUrl: `${publicBaseUrl()}/status/${row.id}/${encodeURIComponent(row.slug)}`,
      published: Boolean(row.published),
      showUptime: Boolean(row.show_uptime),
      description: row.description,
      accentColor: row.accent_color,
      websiteUrl: row.website_url,
      showLogo: Boolean(row.show_logo),
      resourceIds: await this.resourceIds(row.id),
      subscriberCount: Number(row.subscriber_count),
    };
  }
}
