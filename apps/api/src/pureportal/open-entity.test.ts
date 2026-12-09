import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { serveOpenEntityLinks } from "./open-entity.js";

const application = express();
serveOpenEntityLinks(application);

describe("entity links", () => {
  it("redirects an entity to its page", async () => {
    const response = await request(application).get("/open/resource/res_1");
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("/app/monitoring/resources/res_1");
  });

  it("redirects list-only entities to their list", async () => {
    const response = await request(application).get("/open/incident/inc_1");
    expect(response.headers.location).toBe("/app/operations/incidents");
  });

  it("rejects unknown entity types", async () => {
    const response = await request(application).get("/open/constructor/1");
    expect(response.status).toBe(404);
  });
});
