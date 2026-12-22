import { countedPage, cursorQuery, id, operation, page, timestamp } from "@pureportal/api";
import * as z from "zod";
import { auditEvent } from "./reports.js";

const TAG = "Global administration";
const AREA = "admin";
const REASON = "Platform-wide administration stays in the signed-in Mimorii app";
const access = { access: "session", mcp: "excluded", reason: REASON } as const;
const userPath = { userId: id.describe("User ID. Find users with list_platform_users.") };
const teamPath = { teamId: id.describe("Team ID. Find teams with list_platform_teams.") };
const search = z.string().trim().max(100).optional();

export const platformStatistics = z.object({
  totalUsers: z.number().int(),
  enabledUsers: z.number().int(),
  disabledUsers: z.number().int(),
  globalAdministrators: z.number().int(),
  signedInUsers30d: z.number().int(),
  teams: z.number().int(),
  resources: z.number().int(),
  checks: z.number().int(),
  openIncidents: z.number().int(),
  registrations: z.array(z.object({ date: z.iso.date(), count: z.number().int() })),
});

export const platformUser = z.object({
  id,
  email: z.email().nullable(),
  name: z.string(),
  isGlobalAdmin: z.boolean(),
  disabled: z.boolean(),
  lastSignedInAt: timestamp.nullable(),
  twoFactor: z.boolean(),
  teamCount: z.number().int(),
  apiTokenCount: z.number().int(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const platformTeam = z.object({
  id,
  title: z.string(),
  memberCount: z.number().int(),
  ownerName: z.string().nullable(),
  logsEnabled: z.boolean(),
  logsDeletionScheduledAt: timestamp.nullable(),
  lastLogAt: timestamp.nullable(),
  createdAt: timestamp,
});

export const signInProviderTemplates = [
  "entra",
  "google_workspace",
  "okta",
  "keycloak",
  "authentik",
  "generic",
] as const;

export const signInProvider = z.object({
  template: z.enum(signInProviderTemplates),
  issuer: z.url().max(512),
  clientId: z.string().trim().min(1).max(256),
  createsAccounts: z
    .boolean()
    .describe("Whether people without an account get one on first sign-in."),
});

export const lanDiscovery = z.object({
  enabled: z
    .boolean()
    .describe("Whether agents on the local network can find this server's MCP endpoint over mDNS."),
});

export const platformUserStatuses = ["all", "enabled", "disabled", "administrators"] as const;
export const platformTeamLogFilters = ["all", "enabled", "disabled"] as const;

export type PlatformStatistics = z.infer<typeof platformStatistics>;
export type PlatformUser = z.infer<typeof platformUser>;
export type PlatformTeam = z.infer<typeof platformTeam>;
export type SignInProvider = z.infer<typeof signInProvider>;
export type LanDiscovery = z.infer<typeof lanDiscovery>;
export type PlatformUserStatus = (typeof platformUserStatuses)[number];
export type PlatformTeamLogFilter = (typeof platformTeamLogFilters)[number];

export const adminContract = {
  statistics: operation({
    method: "GET",
    path: "/platform-statistics",
    operationId: "get_platform_statistics",
    summary: "Get platform statistics",
    description: "Counts users, teams, resources and open incidents across Mimorii.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({}))
    .output(platformStatistics),
  users: operation({
    method: "GET",
    path: "/platform-users",
    operationId: "list_platform_users",
    summary: "List all users",
    description: "Lists every account by name with its access and activity.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(
      z.object({
        ...cursorQuery,
        search: search.describe("Part of a name or email address."),
        status: z.enum(platformUserStatuses).default("all"),
      })
    )
    .output(countedPage(platformUser)),
  updateUser: operation({
    method: "PATCH",
    path: "/platform-users/{userId}",
    operationId: "update_platform_user",
    summary: "Change account access",
    description:
      "Grants or removes global administration and disables or enables the account. Signs the person out everywhere.",
    tag: TAG,
    area: AREA,
    confirm: true,
    ...access,
  })
    .input(
      z.object({
        ...userPath,
        isGlobalAdmin: z.boolean(),
        disabled: z.boolean(),
        expectedIsGlobalAdmin: z.boolean(),
        expectedDisabled: z.boolean(),
      })
    )
    .output(platformUser),
  revokeSessions: operation({
    method: "POST",
    path: "/platform-users/{userId}/revoke-sessions",
    operationId: "revoke_platform_user_sessions",
    summary: "Sign a user out everywhere",
    description: "Ends every session and deletes the person's API tokens.",
    tag: TAG,
    area: AREA,
    confirm: true,
    destructive: true,
    ...access,
  })
    .input(z.object(userPath))
    .output(z.object({ revoked: z.literal(true) })),
  teams: operation({
    method: "GET",
    path: "/platform-teams",
    operationId: "list_platform_teams",
    summary: "List all teams",
    description: "Lists every team by title with its owner and log status.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(
      z.object({
        ...cursorQuery,
        search: search.describe("Part of a team title, or a team ID."),
        logs: z.enum(platformTeamLogFilters).default("all"),
      })
    )
    .output(countedPage(platformTeam)),
  updateTeam: operation({
    method: "PATCH",
    path: "/platform-teams/{teamId}",
    operationId: "update_platform_team",
    summary: "Turn logs on or off for a team",
    description:
      "Enables logs for a team, or disables them and schedules deletion of the stored logs.",
    tag: TAG,
    area: AREA,
    confirm: true,
    ...access,
  })
    .input(z.object({ ...teamPath, logsEnabled: z.boolean() }))
    .output(platformTeam),
  auditEvents: operation({
    method: "GET",
    path: "/platform-audit-events",
    operationId: "list_platform_audit_events",
    summary: "List platform audit events",
    description: "Lists platform-wide administrative changes, newest first.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(
      z.object({
        ...cursorQuery,
        action: z
          .string()
          .max(120)
          .optional()
          .describe("Only events with this action, e.g. global_admin.user_access_updated."),
      })
    )
    .output(page(auditEvent)),
  signInProvider: operation({
    method: "GET",
    path: "/sign-in-settings",
    operationId: "get_sign_in_provider",
    summary: "Get the sign-in provider",
    description: "Returns the identity provider people can sign in with, if one is connected.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({}))
    .output(z.object({ provider: signInProvider.nullable() })),
  saveSignInProvider: operation({
    method: "PUT",
    path: "/sign-in-settings",
    operationId: "save_sign_in_provider",
    summary: "Connect a sign-in provider",
    description:
      "Connects an OpenID Connect provider for the whole server. Leave the secret empty to keep the stored one.",
    tag: TAG,
    area: AREA,
    confirm: true,
    ...access,
  })
    .input(signInProvider.extend({ clientSecret: z.string().min(1).max(1024).nullable() }))
    .output(z.object({ provider: signInProvider })),
  removeSignInProvider: operation({
    method: "DELETE",
    path: "/sign-in-settings",
    operationId: "remove_sign_in_provider",
    summary: "Remove the sign-in provider",
    description:
      "Disconnects the identity provider; linked people keep their other sign-in methods.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
    ...access,
  })
    .input(z.object({}))
    .output(z.void()),
  lanDiscovery: operation({
    method: "GET",
    path: "/lan-discovery-settings",
    operationId: "get_lan_discovery_settings",
    summary: "Get local network discovery",
    description: "Reads whether Mimorii announces its MCP server to agents on the local network.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({}))
    .output(lanDiscovery),
  updateLanDiscovery: operation({
    method: "PUT",
    path: "/lan-discovery-settings",
    operationId: "update_lan_discovery_settings",
    summary: "Turn local network discovery on or off",
    description:
      "Announces Mimorii's MCP server to agents on the local network over mDNS, or stops announcing it.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(lanDiscovery)
    .output(lanDiscovery),
};
