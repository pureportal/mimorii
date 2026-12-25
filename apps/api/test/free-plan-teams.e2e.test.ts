import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerAccount } from "./fixtures/accounts.js";

const databaseConfigured = Boolean(process.env.DATABASE_URL);

describe.skipIf(!databaseConfigured)("Teams on the free plan", () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.MIMORII_JWT_SECRET = "test-only-secret-with-at-least-thirty-two-characters";
    process.env.MIMORII_SCHEDULER_ENABLED = "false";
    process.env.MIMORII_RATE_LIMIT = "10000";
    process.env.PUBLIC_ORIGIN = "http://localhost:4310";
    const { createApplication } = await import("../src/bootstrap.js");
    app = await createApplication();
    await app.init();
  }, 300_000);

  afterAll(async () => {
    if (app) await app.close();
  }, 60_000);

  const register = (name: string, email = `${name.toLowerCase()}-${randomUUID()}@example.com`) =>
    registerAccount(app, { name, email });

  const createTeam = (account: Awaited<ReturnType<typeof register>>, title: string) =>
    request(app.getHttpServer()).post("/api/v1/teams").set(account.session).send({ title });

  it("gives every new account its own team and refuses a second one", async () => {
    const first = await register("First");
    const second = await register("Second");

    expect(first.teams).toMatchObject([{ title: "First's team", role: "owner" }]);
    expect(second.teams).toMatchObject([{ title: "Second's team", role: "owner" }]);
    await createTeam(second, "Another").expect(403);
  });

  it("lets an invited person join without an extra team and create one later", async () => {
    const owner = await register("Owner");
    const email = `invited-${randomUUID()}@example.com`;
    const invitation = await request(app.getHttpServer())
      .post(`/api/v1/teams/${owner.teams[0]!.id}/invitations`)
      .set(owner.session)
      .send({ email, role: "member" })
      .expect(201);

    const invited = await register("Invited", email);
    expect(invited.teams).toEqual([]);

    await request(app.getHttpServer())
      .post("/api/v1/team-invitations/accept")
      .set(invited.session)
      .send({ token: invitation.body.token })
      .expect((response) => expect(response.status).toBeLessThan(300));
    await createTeam(invited, "Own").expect(201);
    await createTeam(invited, "Second").expect(403);
  });
});
