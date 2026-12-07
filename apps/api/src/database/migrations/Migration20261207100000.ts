import { Migration } from "@mikro-orm/migrations";

export class Migration20261207100000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      CREATE TABLE incident_notes (
        id TEXT PRIMARY KEY,
        incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX incident_notes_incident_idx ON incident_notes (incident_id, created_at DESC);
    `);
  }

  override async down(): Promise<void> {
    this.addSql("DROP TABLE incident_notes;");
  }
}
