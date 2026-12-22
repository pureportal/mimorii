import { Migration } from "@mikro-orm/migrations";

export class Migration20261222000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      CREATE TABLE connected_app_alerts (
        grant_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        day DATE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (grant_id, kind, day)
      );
    `);
  }

  override async down(): Promise<void> {
    this.addSql("DROP TABLE connected_app_alerts;");
  }
}
