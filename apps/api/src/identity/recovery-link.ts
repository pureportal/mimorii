import pg from "pg";
import { publicBaseUrl } from "../common/public-url.js";
import { databaseUrl } from "../mikro-orm.config.js";
import { ACTION_PAGE_PATH, createMimoriiAuth } from "./mimorii-auth.js";

export async function issueRecoveryLink(email: string): Promise<string | null> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const auth = createMimoriiAuth({ pool, mailer: null, registrationOpen: false });
    const token = await auth.issueRecoveryToken(email);
    return token ? `${publicBaseUrl()}${ACTION_PAGE_PATH}#action=recover&token=${token}` : null;
  } finally {
    await pool.end();
  }
}
