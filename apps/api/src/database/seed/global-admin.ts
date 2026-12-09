import type { DatabaseService } from "../database.service.js";

export function assertSeedAccountConfigured(environment: NodeJS.ProcessEnv = process.env): void {
  if (environment.NODE_ENV === "production" && !environment.MIMORII_SEED_EMAIL?.trim()) {
    throw new Error("Production seeding requires MIMORII_SEED_EMAIL");
  }
}

export function globalAdminSeedEnabled(environment: NodeJS.ProcessEnv = process.env): boolean {
  const configured = environment.MIMORII_SEED_GLOBAL_ADMIN?.trim().toLowerCase();
  if (configured && configured !== "true" && configured !== "false") {
    throw new Error("MIMORII_SEED_GLOBAL_ADMIN must be true or false");
  }
  const enabled = configured ? configured === "true" : environment.NODE_ENV !== "production";
  if (enabled) assertSeedAccountConfigured(environment);
  return enabled;
}

export async function seedGlobalAdministrator(
  database: DatabaseService,
  userId: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<boolean> {
  if (!globalAdminSeedEnabled(environment)) return false;
  const result = await database.run(
    `UPDATE users SET is_global_admin = TRUE, status = 'active', updated_at = ? WHERE id = ?`,
    new Date().toISOString(),
    userId
  );
  if (result.changes === 0) throw new Error("Seed user is unavailable");
  return true;
}
