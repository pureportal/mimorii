import { NotFoundException } from "@nestjs/common";
import { call, os } from "@orpc/server";
import { ApiError, type ApiContext } from "@pureportal/api";
import { describe, expect, it } from "vitest";
import { EntitlementRequiredException } from "../billing/billing.service.js";
import { httpErrors } from "./http-errors.js";

const context: ApiContext = { actor: null, requestId: "request-1", limitOperation: () => null };

function failingWith(error: Error) {
  return os
    .$context<ApiContext>()
    .use(httpErrors)
    .handler(() => {
      throw error;
    });
}

describe("httpErrors", () => {
  it("answers missing entitlements as forbidden with the upgrade message", async () => {
    const failure = call(failingWith(new EntitlementRequiredException("slo")), undefined, {
      context,
    });

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({
      code: "forbidden",
      status: 403,
      message: "Upgrade to use this feature",
    });
  });

  it("keeps the status of Nest exceptions", async () => {
    await expect(
      call(failingWith(new NotFoundException("Team not found")), undefined, { context })
    ).rejects.toMatchObject({ code: "not_found", status: 404, message: "Team not found" });
  });
});
