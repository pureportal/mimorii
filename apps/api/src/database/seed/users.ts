import { termsVersion } from "@mimorii/contracts";
import type { DatabaseService } from "../database.service.js";

export async function insertSeedUser(
  database: DatabaseService,
  user: { id: string; email: string; name: string; createdAt: string; updatedAt: string }
): Promise<void> {
  await database.run(
    `INSERT INTO users (id, email, email_verified_at, display_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email, display_name = excluded.display_name,
     updated_at = excluded.updated_at`,
    user.id,
    user.email,
    user.createdAt,
    user.name,
    user.createdAt,
    user.updatedAt
  );
  await database.run(
    `INSERT INTO auth_legal_acceptances (user_id, document, version, accepted_at)
     SELECT ?, document, ?, ? FROM (VALUES ('terms'), ('privacy')) AS documents(document)
     ON CONFLICT DO NOTHING`,
    user.id,
    termsVersion,
    user.createdAt
  );
}
