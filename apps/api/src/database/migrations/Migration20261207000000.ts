import { Migration } from "@mikro-orm/migrations";

export class Migration20261207000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      DROP TABLE sponsorship_applications;
      DROP TABLE sponsors;
      ALTER TABLE platform_settings
        DROP COLUMN sponsorship_applications_enabled,
        DROP COLUMN sponsorship_application_retention_days;
    `);
  }

  override async down(): Promise<void> {
    throw new Error("Removed sponsorships cannot be restored");
  }
}
