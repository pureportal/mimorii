import { Migration } from "@mikro-orm/migrations";

export class Migration20261215000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      INSERT INTO auth_settings (registration, passkey, password, email_code, email_link, pureportal)
      SELECT CASE WHEN registration_enabled THEN 'open' ELSE 'closed' END,
        TRUE, TRUE, TRUE, TRUE, FALSE
      FROM platform_settings
      WHERE EXISTS (SELECT 1 FROM users);

      DROP TABLE platform_settings;
    `);
  }

  override async down(): Promise<void> {
    throw new Error("Registration moved to the sign-in settings");
  }
}
