import { Migration } from "@mikro-orm/migrations";

export class Migration20261222100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      CREATE TABLE lan_discovery_settings (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        enabled BOOLEAN NOT NULL,
        updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );
    `);
  }

  override async down(): Promise<void> {
    this.addSql("DROP TABLE lan_discovery_settings;");
  }
}
