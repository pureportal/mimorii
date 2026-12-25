import { Migration } from "@mikro-orm/migrations";

export class Migration20261225180000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      CREATE TABLE traffic_counts (
        site_id TEXT NOT NULL REFERENCES traffic_sites(id) ON DELETE CASCADE,
        bucket TIMESTAMPTZ NOT NULL,
        dimension TEXT NOT NULL,
        value TEXT NOT NULL,
        pageviews INTEGER NOT NULL,
        visits INTEGER NOT NULL,
        PRIMARY KEY (site_id, dimension, bucket, value)
      );

      CREATE INDEX idx_traffic_counts_bucket ON traffic_counts(bucket);

      ALTER TABLE traffic_events
        ADD COLUMN consented BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN utm_medium TEXT,
        ADD COLUMN properties JSONB;

      CREATE INDEX idx_traffic_events_visitor
        ON traffic_events(site_id, visitor_hash, occurred_at);
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`
      DROP INDEX idx_traffic_events_visitor;
      ALTER TABLE traffic_events
        DROP COLUMN properties,
        DROP COLUMN utm_medium,
        DROP COLUMN consented;
      DROP TABLE traffic_counts;
    `);
  }
}
