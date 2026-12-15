import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { MailService } from "./mail.service.js";

@Module({
  imports: [IdentityModule],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
