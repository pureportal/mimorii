import { UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import type { JwtService } from "@nestjs/jwt";
import { describe, expect, it, vi } from "vitest";
import type { DatabaseService } from "../database/database.service.js";
import { AuthGuard } from "./auth.guard.js";
import { SessionService } from "./session.service.js";
import type { AuthenticatedRequest } from "./current-user.decorator.js";

describe("REST authentication guard", () => {
  it("rejects a bearer token that is not a session", async () => {
    const verifyAsync = vi.fn(async () => {
      throw new Error("Not a web session JWT");
    });
    const database = { get: vi.fn(), run: vi.fn() };
    const guard = createGuard(database, verifyAsync);

    await expect(
      guard.canActivate(context("Bearer mimorii_pat_resource_token"))
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(database.get).not.toHaveBeenCalled();
  });

  it("accepts a JWT only while its backing session remains active", async () => {
    const verifyAsync = vi.fn(async () => ({ sub: "user-1", v: 2, sid: "session-1" }));
    const database = {
      get: vi.fn(async () => userRow),
      run: vi.fn(),
    };
    const guard = createGuard(database, verifyAsync);
    const executionContext = context("Bearer session-jwt");

    await expect(guard.canActivate(executionContext)).resolves.toBe(true);
    expect(executionContext.switchToHttp().getRequest<AuthenticatedRequest>().user).toMatchObject({
      id: "user-1",
    });
    expect(database.get).toHaveBeenCalledWith(
      expect.stringContaining("JOIN user_sessions"),
      "user-1",
      "session-1",
      expect.any(String)
    );
  });

  it("rejects a JWT without a session identifier", async () => {
    const verifyAsync = vi.fn(async () => ({ sub: "user-1", v: 2 }));
    const database = { get: vi.fn(), run: vi.fn() };
    const guard = createGuard(database, verifyAsync);

    await expect(guard.canActivate(context("Bearer session-jwt"))).rejects.toBeInstanceOf(
      UnauthorizedException
    );
    expect(database.get).not.toHaveBeenCalled();
  });
});

const userRow = {
  id: "user-1",
  email: "user@example.com",
  name: "User",
  password_hash: "password-hash",
  token_version: 2,
  is_global_admin: false,
  acknowledged_tour_ids: [],
  disabled_at: null,
  last_signed_in_at: null,
  created_at: "2026-08-01T00:00:00.000Z",
  updated_at: "2026-08-01T00:00:00.000Z",
};

function createGuard(
  database: { get: ReturnType<typeof vi.fn>; run: ReturnType<typeof vi.fn> },
  verifyAsync = vi.fn()
): AuthGuard {
  const sessions = new SessionService(
    database as unknown as DatabaseService,
    { verifyAsync } as unknown as JwtService
  );
  return new AuthGuard(sessions);
}

function context(
  authorization: string,
  options: { method?: string; params?: Record<string, string> } = {}
): ExecutionContext {
  const request = {
    headers: { authorization },
    method: options.method ?? "GET",
    params: options.params ?? {},
  };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}
