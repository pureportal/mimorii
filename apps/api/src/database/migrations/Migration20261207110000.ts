import { Migration } from "@mikro-orm/migrations";

export class Migration20261207110000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      ALTER TABLE service_level_objectives DROP CONSTRAINT service_level_objectives_breach_state_check;
      UPDATE service_level_objectives SET breach_state = REPLACE(breach_state, '-', '_')
        WHERE breach_state IN ('at-risk', 'no-data');
      ALTER TABLE service_level_objectives ALTER COLUMN breach_state SET DEFAULT 'no_data';
      ALTER TABLE service_level_objectives ADD CONSTRAINT service_level_objectives_breach_state_check
        CHECK (breach_state IN ('met', 'at_risk', 'breached', 'no_data'));
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`
      ALTER TABLE service_level_objectives DROP CONSTRAINT service_level_objectives_breach_state_check;
      UPDATE service_level_objectives SET breach_state = REPLACE(breach_state, '_', '-')
        WHERE breach_state IN ('at_risk', 'no_data');
      ALTER TABLE service_level_objectives ALTER COLUMN breach_state SET DEFAULT 'no-data';
      ALTER TABLE service_level_objectives ADD CONSTRAINT service_level_objectives_breach_state_check
        CHECK (breach_state IN ('met', 'at-risk', 'breached', 'no-data'));
    `);
  }
}
