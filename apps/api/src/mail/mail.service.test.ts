import type { Mailer } from "@pureportal/auth";
import { describe, expect, it, vi } from "vitest";
import type { IdentityService } from "../identity/identity.service.js";
import { MailService } from "./mail.service.js";

function mailService(mailer: Mailer | null) {
  const identity = { auth: { mailer: async () => mailer } };
  return new MailService(identity as unknown as IdentityService);
}

describe("MailService", () => {
  it("sends each recipient the text with an escaped HTML copy", async () => {
    const send = vi.fn<Mailer["send"]>(async () => {});
    const mail = mailService({ send });

    expect(await mail.available()).toBe(true);
    await mail.send(["a@example.com", "b@example.com"], "Alert", "Down <api>\n\nCheck & retry");

    expect(send.mock.calls.map(([message]) => message.to)).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
    expect(send).toHaveBeenCalledWith({
      to: "a@example.com",
      subject: "Alert",
      text: "Down <api>\n\nCheck & retry",
      html: "<p>Down &lt;api&gt;</p><p>Check &amp; retry</p>",
    });
  });

  it("refuses to send without mail delivery", async () => {
    const mail = mailService(null);

    expect(await mail.available()).toBe(false);
    await expect(mail.send("a@example.com", "Alert", "Down")).rejects.toThrow(
      "Mail delivery is not configured"
    );
  });
});
