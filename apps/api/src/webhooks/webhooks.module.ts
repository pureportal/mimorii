import { Module } from "@nestjs/common";
import { MailModule } from "../mail/mail.module.js";
import { KitModule } from "../pureportal/kit.module.js";
import { WebhookEventsService } from "./webhook-events.service.js";

@Module({
  imports: [KitModule, MailModule],
  providers: [WebhookEventsService],
  exports: [WebhookEventsService],
})
export class WebhooksModule {}
