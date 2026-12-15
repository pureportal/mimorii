import { Injectable, Logger } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import {
  createDeliveryWorker,
  createWebhookPublisher,
  type DeliveryWorker,
  type DisabledSubscription,
  type WebhookPublisher,
} from "@pureportal/webhooks";
import { entityLinks } from "../common/entity-links.js";
import { MailService } from "../mail/mail.service.js";
import { SLUG } from "../contract/shared.js";
import { DatabaseService } from "../database/database.service.js";
import { KitService } from "../pureportal/kit.service.js";
import { mimoriiEvents, type MimoriiEventType } from "./events.js";

export interface EventSubject {
  type: string;
  id: string;
  title: string;
}

@Injectable()
export class WebhookEventsService {
  private readonly logger = new Logger(WebhookEventsService.name);
  private readonly publisher: WebhookPublisher;
  private readonly worker: DeliveryWorker;
  private delivering = false;

  constructor(
    kit: KitService,
    private readonly database: DatabaseService,
    private readonly mail: MailService
  ) {
    this.publisher = createWebhookPublisher({ store: kit.webhookStore, events: mimoriiEvents });
    this.worker = createDeliveryWorker({
      store: kit.webhookStore,
      slug: SLUG,
      onDisabled: (subscription) => this.notifyDisabled(subscription),
    });
  }

  async publish(
    teamId: string,
    type: MimoriiEventType,
    subject: EventSubject,
    data: Record<string, unknown>
  ): Promise<void> {
    try {
      const members = await this.database.all<{ user_id: string }>(
        "SELECT user_id FROM team_members WHERE team_id = ? AND joined_at IS NOT NULL",
        teamId
      );
      if (members.length === 0) return;
      await this.publisher({
        type,
        subject: { ...entityLinks(subject.type, subject.id), title: subject.title },
        data: { teamId, ...data },
        audience: { userIds: members.map((member) => member.user_id) },
      });
    } catch (error) {
      this.logger.error(`Could not publish ${type}: ${describe(error)}`);
    }
  }

  @Interval(5_000)
  async deliver(): Promise<void> {
    if (process.env.MIMORII_SCHEDULER_ENABLED === "false" || this.delivering) return;
    this.delivering = true;
    try {
      await this.worker.runOnce();
    } finally {
      this.delivering = false;
    }
  }

  @Interval(6 * 3_600_000)
  async prune(): Promise<void> {
    if (process.env.MIMORII_SCHEDULER_ENABLED === "false") return;
    await this.worker.prune();
  }

  private async notifyDisabled(subscription: DisabledSubscription): Promise<void> {
    const owner = await this.database.get<{ email: string }>(
      "SELECT email FROM users WHERE id = ?",
      subscription.userId
    );
    if (!owner || !(await this.mail.available())) {
      this.logger.warn(`Disabled the webhook ${subscription.url} after 3 days of failures`);
      return;
    }
    await this.mail.send(
      owner.email,
      "Mimorii stopped a webhook",
      `Mimorii stopped sending events to ${subscription.url} because it failed for 3 days. Redeliver one of its deliveries under Settings → Webhooks to turn it on again.`
    );
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}
