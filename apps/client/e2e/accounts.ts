import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { appRoutes } from "@mimorii/contracts";
import { expect, type Page } from "@playwright/test";
import pg from "pg";
import { parityEnvironment } from "./environment.ts";

const RECOVER_ACCOUNT = fileURLToPath(
  new URL("../../api/dist/identity/recover-account.js", import.meta.url)
);

export async function signInNewAccount(page: Page): Promise<string> {
  const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
  const pool = new pg.Pool({ connectionString: parityEnvironment.DATABASE_URL });
  try {
    const { rows } = await pool.query<{ id: string }>(
      "INSERT INTO users (email, email_verified_at, display_name) VALUES ($1, now(), 'E2E User') RETURNING id",
      [email]
    );
    const teamId = randomUUID();
    await pool.query(
      "INSERT INTO teams (id, name, created_by, created_at, updated_at) VALUES ($1, 'E2E team', $2, now(), now())",
      [teamId, rows[0]!.id]
    );
    await pool.query(
      "INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES ($1, $2, 'owner', now())",
      [teamId, rows[0]!.id]
    );
  } finally {
    await pool.end();
  }
  const link = execFileSync(process.execPath, [RECOVER_ACCOUNT, email], {
    env: { ...process.env, ...parityEnvironment },
    encoding: "utf8",
  }).trim();
  await page.goto(link);
  await expect(page).toHaveURL(new RegExp(`${appRoutes.account}$`));
  return email;
}
