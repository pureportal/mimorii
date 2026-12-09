import { Module } from "@nestjs/common";
import { KitModule } from "../pureportal/kit.module.js";
import { WebhookEventsService } from "./webhook-events.service.js";

@Module({
  imports: [KitModule],
  providers: [WebhookEventsService],
  exports: [WebhookEventsService],
})
export class WebhooksModule {}
