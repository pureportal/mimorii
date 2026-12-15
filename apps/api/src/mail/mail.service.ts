import { Injectable } from "@nestjs/common";
import { IdentityService } from "../identity/identity.service.js";

const htmlEntities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function textToHtml(text: string): string {
  const escaped = text.replace(/[&<>"']/g, (character) => htmlEntities[character]!);
  return escaped
    .split("\n\n")
    .map((paragraph) => `<p>${paragraph.replaceAll("\n", "<br>")}</p>`)
    .join("");
}

@Injectable()
export class MailService {
  constructor(private readonly identity: IdentityService) {}

  async available(): Promise<boolean> {
    return (await this.identity.auth.mailer()) !== null;
  }

  async send(to: string | string[], subject: string, text: string): Promise<void> {
    const mailer = await this.identity.auth.mailer();
    if (!mailer) throw new Error("Mail delivery is not configured");
    const html = textToHtml(text);
    await Promise.all(
      [to].flat().map((recipient) => mailer.send({ to: recipient, subject, text, html }))
    );
  }
}
