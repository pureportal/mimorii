import { Migration } from "@mikro-orm/migrations";
import { authMigrations, organizationMigrations } from "@pureportal/auth";

export class Migration20261210000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      CREATE TEMPORARY TABLE previous_users ON COMMIT DROP AS SELECT * FROM users;

      DROP TABLE user_sessions, user_recovery_codes, user_two_factor, two_factor_challenges,
        password_reset_tokens;

      CREATE TEMPORARY TABLE previous_user_references ON COMMIT DROP AS
        SELECT c.conrelid::regclass::TEXT AS table_name, c.conname AS name,
          a.attname AS column_name, pg_get_constraintdef(c.oid) AS definition
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass
          AND c.conrelid <> 'users'::regclass;

      DO $$
      DECLARE reference RECORD;
      BEGIN
        FOR reference IN SELECT * FROM previous_user_references LOOP
          EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', reference.table_name, reference.name);
          EXECUTE format('ALTER TABLE %s ALTER COLUMN %I TYPE UUID USING %I::UUID',
            reference.table_name, reference.column_name, reference.column_name);
        END LOOP;
      END $$;

      DROP TABLE users;

      CREATE TABLE IF NOT EXISTS pureportal_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    for (const migration of [...authMigrations, ...organizationMigrations]) {
      this.addSql(migration.sql);
      this.addSql(`INSERT INTO pureportal_migrations (id) VALUES ('${migration.id}');`);
    }
    this.addSql(`
      ALTER TABLE users
        ADD COLUMN name TEXT GENERATED ALWAYS AS (COALESCE(display_name, email, '')) STORED,
        ADD COLUMN is_global_admin BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN acknowledged_tour_ids JSONB NOT NULL DEFAULT '[]'::JSONB,
        ADD CONSTRAINT users_acknowledged_tour_ids_array
          CHECK (jsonb_typeof(acknowledged_tour_ids) = 'array');

      INSERT INTO users (id, email, display_name, status, created_at, updated_at,
        is_global_admin, acknowledged_tour_ids)
      SELECT id::UUID, LOWER(email), name,
        CASE WHEN disabled_at IS NULL THEN 'active' ELSE 'disabled' END,
        created_at, updated_at, is_global_admin, acknowledged_tour_ids
      FROM previous_users;

      INSERT INTO auth_legal_acceptances (user_id, document, version, accepted_at)
      SELECT id::UUID, document.name, terms_version, terms_accepted_at
      FROM previous_users
      CROSS JOIN (VALUES ('terms'), ('privacy')) AS document(name)
      WHERE terms_version IS NOT NULL AND terms_accepted_at IS NOT NULL;

      DO $$
      DECLARE reference RECORD;
      BEGIN
        FOR reference IN SELECT * FROM previous_user_references LOOP
          EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',
            reference.table_name, reference.name, reference.definition);
        END LOOP;
      END $$;
    `);
  }

  override async down(): Promise<void> {
    throw new Error("Passwords, two-factor secrets and sessions moved to PurePortal sign-in");
  }
}
