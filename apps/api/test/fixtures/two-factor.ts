import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { expect } from "vitest";
import { decodeBase32, totpCode, totpStep } from "../../src/auth/totp.js";
import type { AuthSession, SignInChallenge } from "../../src/contract/account.js";
import { DatabaseService } from "../../src/database/database.service.js";

const authenticatorSecrets = new Map<string, Buffer>();
let clients = 0;

interface TwoFactorEnrollment {
  session: AuthSession;
  recoveryCodes: string[];
}

export function clientAddress(): string {
  clients += 1;
  return `198.51.${Math.floor(clients / 250) % 250}.${(clients % 250) + 1}`;
}

export function authenticatorCode(secret: Buffer, offsetSteps = 0): string {
  return totpCode(secret, totpStep(Date.now()) + offsetSteps);
}

export function authenticatorSecret(email: string): Buffer {
  const secret = authenticatorSecrets.get(email.toLowerCase());
  if (!secret) throw new Error(`No authenticator is enrolled for ${email}`);
  return secret;
}

export async function enrollAuthenticator(
  app: INestApplication,
  challenge: SignInChallenge,
  email: string
): Promise<TwoFactorEnrollment> {
  if (challenge.purpose !== "enrollment") throw new Error("Challenge does not enroll");
  const secret = decodeBase32(challenge.setup.secret);
  const response = await request(app.getHttpServer())
    .post("/api/v1/two-factor-challenges/enroll")
    .set("x-forwarded-for", clientAddress())
    .send({ challengeToken: challenge.challengeToken, code: authenticatorCode(secret) });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  authenticatorSecrets.set(email.toLowerCase(), secret);
  return response.body as TwoFactorEnrollment;
}

export async function verifyAuthenticator(
  app: INestApplication,
  challenge: SignInChallenge,
  email: string
): Promise<AuthSession> {
  if (challenge.purpose !== "sign_in") throw new Error("Challenge does not verify");
  await allowAuthenticatorCodeReuse(app, email);
  const response = await request(app.getHttpServer())
    .post("/api/v1/two-factor-challenges/verify")
    .set("x-forwarded-for", clientAddress())
    .send({
      challengeToken: challenge.challengeToken,
      code: authenticatorCode(authenticatorSecret(email)),
    });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as AuthSession;
}

export async function signIn(
  app: INestApplication,
  email: string,
  password: string
): Promise<AuthSession> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/sessions")
    .set("x-forwarded-for", clientAddress())
    .send({ email, password });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  const challenge = response.body as SignInChallenge;
  return challenge.purpose === "enrollment"
    ? (await enrollAuthenticator(app, challenge, email)).session
    : verifyAuthenticator(app, challenge, email);
}

export async function registerAccount(
  app: INestApplication,
  input: { name: string; email: string; password: string }
): Promise<AuthSession> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/users")
    .set("x-forwarded-for", clientAddress())
    .send({ ...input, acceptedTerms: true });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return (await enrollAuthenticator(app, response.body as SignInChallenge, input.email)).session;
}

async function allowAuthenticatorCodeReuse(app: INestApplication, email: string): Promise<void> {
  await app.get(DatabaseService).run(
    `UPDATE user_two_factor SET last_used_step = NULL
       WHERE user_id = (SELECT id FROM users WHERE email = ?)`,
    email.toLowerCase()
  );
}
