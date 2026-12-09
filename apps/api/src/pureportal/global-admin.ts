import { os } from "@orpc/server";
import { actorOf, ApiError, type ApiContext } from "@pureportal/api";
import type { DatabaseService } from "../database/database.service.js";

export function globalAdminOnly(database: DatabaseService) {
  return os.$context<ApiContext>().middleware(async ({ context, next }) => {
    const row = await database.get<{ is_global_admin: boolean }>(
      "SELECT is_global_admin FROM users WHERE id = ? AND disabled_at IS NULL",
      actorOf(context).userId
    );
    if (row?.is_global_admin !== true) {
      throw new ApiError("forbidden", "Global administrator access required");
    }
    return next();
  });
}
