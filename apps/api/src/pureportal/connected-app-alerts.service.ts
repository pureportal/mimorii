import { Inject, Injectable, Logger } from "@nestjs/common";
import type { AuditAlert, AuditEvent } from "@pureportal/server";
import { publicBaseUrl } from "../common/public-url.js";
import { DatabaseService } from "../database/database.service.js";
import { MailService } from "../mail/mail.service.js";
import { KitService } from "./kit.service.js";

const ALERTS: Record<
  AuditAlert,
  (name: string, tool: string) => { subject: string; text: string }
> = {
  first_call: (name, tool) => ({
    subject: `${name} used a new tool`,
    text: `${name} called ${tool} for the first time.`,
  }),
  call_spike: (name) => ({
    subject: `${name} is making unusually many calls`,
    text: `${name} made far more calls today than usual.`,
  }),
  write_spike: (name) => ({
    subject: `${name} is making unusually many changes`,
    text: `${name} made far more changes today than usual.`,
  }),
};

@Injectable()
export class ConnectedAppAlertsService {
  private readonly logger = new Logger(ConnectedAppAlertsService.name);

  constructor(
    private readonly kit: KitService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    private readonly mail: MailService
  ) {}

  notify(alert: AuditAlert, event: AuditEvent): Promise<void> {
    return this.deliver(alert, event).catch((error: unknown) =>
      this.logger.error(`Could not alert the owner of grant ${event.grantId}`, error)
    );
  }

  private async deliver(alert: AuditAlert, event: AuditEvent): Promise<void> {
    const app = (await this.kit.authorizationServer.connectedApps(event.userId)).find(
      (connected) => connected.id === event.grantId
    );
    if (!app) return;
    const { changes } = await this.database.run(
      `INSERT INTO connected_app_alerts (grant_id, kind, day) VALUES (?, ?, ?)
       ON CONFLICT DO NOTHING`,
      app.id,
      alert,
      event.at.toISOString().slice(0, 10)
    );
    if (changes === 0) return;
    const { subject, text } = ALERTS[alert](app.name, event.tool);
    const owner = await this.database.get<{ email: string }>(
      "SELECT email FROM users WHERE id = ?",
      event.userId
    );
    if (!owner || !(await this.mail.available())) {
      this.logger.warn(`${text} Grant ${app.id}`);
      return;
    }
    await this.mail.send(
      owner.email,
      subject,
      `${text}\n\nReview or revoke it: ${publicBaseUrl()}/settings/connected-apps?app=${app.id}`
    );
  }
}
