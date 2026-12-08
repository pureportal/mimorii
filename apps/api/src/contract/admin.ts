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
  email: z.email(),
  name: z.string(),
  isGlobalAdmin: z.boolean(),
  disabledAt: timestamp.nullable(),
  lastSignedInAt: timestamp.nullable(),
  twoFactorEnabledAt: timestamp.nullable(),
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

export const platformSettings = z.object({
  registrationEnabled: z.boolean(),
  revision: z.number().int(),
  updatedAt: timestamp,
});

export const issuedPasswordReset = z.object({
  url: z.url(),
  expiresAt: timestamp,
  emailed: z.boolean(),
});

export const platformUserStatuses = ["all", "enabled", "disabled", "administrators"] as const;
export const platformTeamLogFilters = ["all", "enabled", "disabled"] as const;

export type PlatformStatistics = z.infer<typeof platformStatistics>;
export type PlatformUser = z.infer<typeof platformUser>;
export type PlatformTeam = z.infer<typeof platformTeam>;
export type PlatformSettings = z.infer<typeof platformSettings>;
export type IssuedPasswordReset = z.infer<typeof issuedPasswordReset>;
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
  issuePasswordReset: operation({
    method: "POST",
    path: "/platform-users/{userId}/password-reset",
    operationId: "issue_password_reset",
    summary: "Create a password reset link",
    description: "Creates a reset link for someone else and can email it to them.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({ ...userPath, sendEmail: z.boolean() }))
    .output(issuedPasswordReset),
  resetTwoFactor: operation({
    method: "DELETE",
    path: "/platform-users/{userId}/two-factor",
    operationId: "reset_platform_user_two_factor",
    summary: "Reset two-factor sign-in",
    description: "Removes the person's authenticator so they set up a new one at the next sign-in.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
    ...access,
  })
    .input(z.object(userPath))
    .output(z.void()),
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
  settings: operation({
    method: "GET",
    path: "/platform-settings",
    operationId: "get_platform_settings",
    summary: "Get platform settings",
    description: "Returns whether new accounts can register.",
    tag: TAG,
    area: AREA,
    ...access,
  })
    .input(z.object({}))
    .output(platformSettings),
  updateSettings: operation({
    method: "PATCH",
    path: "/platform-settings",
    operationId: "update_platform_settings",
    summary: "Change platform settings",
    description: "Opens or closes registration. Fails when someone changed the settings first.",
    tag: TAG,
    area: AREA,
    confirm: true,
    ...access,
  })
    .input(
      z.object({
        registrationEnabled: z.boolean(),
        expectedRevision: z.number().int().min(1),
      })
    )
    .output(platformSettings),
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
          .describe("Only events with this action, e.g. platform.settings_updated."),
      })
    )
    .output(page(auditEvent)),
};
