import type { TeamRole } from "@mimorii/contracts";
import { AsyncLocalStorage } from "node:async_hooks";

export const apiTokenTeamRoles = new AsyncLocalStorage<ReadonlyMap<string, TeamRole>>();
