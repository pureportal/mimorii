import type { INestApplication } from "@nestjs/common";
import type { AuthUser } from "@pureportal/auth";
import request from "supertest";
import { expect } from "vitest";
import { publicBaseUrl } from "../../src/common/public-url.js";
import { DatabaseService } from "../../src/database/database.service.js";
import { IdentityService } from "../../src/identity/identity.service.js";

export type SessionHeaders = {
  cookie: string;
  origin: string;
};

export interface TestAccount {
  session: SessionHeaders;
  user: { id: string; email: string; name: string };
  teams: Array<{ id: string; title: string; role: string }>;
}

interface UserRow {
  id: string;
  email: string;
  email_verified_at: Date | null;
  display_name: string | null;
  locale: string | null;
  status: AuthUser["status"];
}

let clients = 0;

export function clientAddress(): string {
  clients += 1;
  return `198.51.${Math.floor(clients / 250) % 250}.${(clients % 250) + 1}`;
}

export async function registerAccount(
  app: INestApplication,
  input: { name: string; email: string }
): Promise<TestAccount> {
  const auth = app.get(IdentityService).auth;
  const { rows } = await auth.context.pool.query<UserRow>(
    `insert into users (email, email_verified_at, display_name) values ($1, now(), $2)
     returning id, email, email_verified_at, display_name, locale, status`,
    [input.email.toLowerCase(), input.name]
  );
  const created = rows[0]!;
  await auth.context.hooks.userCreated?.(
    {
      id: created.id,
      email: created.email,
      emailVerifiedAt: created.email_verified_at,
      displayName: created.display_name,
      locale: created.locale,
      status: created.status,
    },
    "registration"
  );
  return signIn(app, input.email);
}

export async function signIn(app: INestApplication, email: string): Promise<TestAccount> {
  const token = await app.get(IdentityService).auth.issueRecoveryToken(email);
  expect(token, `No active account uses ${email}`).toBeTypeOf("string");
  const origin = publicBaseUrl();
  const response = await request(app.getHttpServer())
    .post("/auth/setup/recover")
    .set({
      host: new URL(origin).host,
      origin,
      "content-type": "application/json",
      "x-forwarded-for": clientAddress(),
    })
    .send({ token });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  const cookies = ([] as string[]).concat(response.headers["set-cookie"] ?? []);
  const session = {
    cookie: cookies.map((cookie) => cookie.split(";")[0]).join("; "),
    origin,
  };
  return { session, ...(await accountOf(app, email)) };
}

async function accountOf(
  app: INestApplication,
  email: string
): Promise<Pick<TestAccount, "user" | "teams">> {
  const database = app.get(DatabaseService);
  const user = await database.get<TestAccount["user"]>(
    "SELECT id, email, name FROM users WHERE email = ?",
    email.toLowerCase()
  );
  if (!user) throw new Error(`No account uses ${email}`);
  const teams = await database.all<TestAccount["teams"][number]>(
    `SELECT t.id, t.name AS title, m.role FROM teams t
     JOIN team_members m ON m.team_id = t.id
     WHERE m.user_id = ? ORDER BY m.joined_at, t.created_at`,
    user.id
  );
  return { user, teams };
}
