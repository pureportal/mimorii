import { Migration } from "@mikro-orm/migrations";

export class Migration20261209000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      DROP TABLE IF EXISTS api_token_teams, api_tokens, oauth_access_tokens, oauth_refresh_tokens,
        oauth_authorization_codes, oauth_grants CASCADE;
    `);
  }

  override async down(): Promise<void> {
    throw new Error("Legacy API tokens and OAuth grants cannot be restored");
  }
}
