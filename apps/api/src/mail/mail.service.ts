import { Injectable } from "@nestjs/common";
import nodemailer from "nodemailer";
import { IdentityService } from "../identity/identity.service.js";

@Injectable()
export class MailService {
  constructor(private readonly identity: IdentityService) {}

  async available(): Promise<boolean> {
    return (await this.smtp()) !== null;
  }

  async send(to: string | string[], subject: string, text: string, html?: string): Promise<void> {
    const smtp = await this.smtp();
    if (!smtp) throw new Error("Mail delivery is not configured");
    await nodemailer
      .createTransport(smtp.url)
      .sendMail({ from: smtp.from, to, subject, text, ...(html ? { html } : {}) });
  }

  private async smtp() {
    const { context } = this.identity.auth;
    return (await context.settingsCache.load(context)).smtp;
  }
}
