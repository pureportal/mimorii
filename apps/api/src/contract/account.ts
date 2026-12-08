import { download, id, operation, timestamp } from "@pureportal/api";
import * as z from "zod";
import { team } from "./teams.js";

const TAG = "Account";
const AREA = "account";
const PUBLIC_REASON = "Signing in and recovering access happen before the person has a token";
const SESSION_REASON = "Only the signed-in person manages their own account in the Mimorii app";
const MINUTE = 60_000;

const email = z.email().max(320);
const currentPassword = z.string().min(1).max(128);
const newPassword = z
  .string()
  .min(12)
  .max(128)
  .regex(/[a-z]/, "Password must include a lowercase letter")
  .regex(/[A-Z]/, "Password must include an uppercase letter")
  .regex(/[0-9]/, "Password must include a number");
const personName = z.string().min(2).max(100);
const refreshToken = z.string().min(32).max(128);
const code = z.string().min(6).max(32).describe("Authenticator or recovery code.");
const challenge = { challengeToken: z.string().min(32).max(128), code };
const stepUp = { password: currentPassword, code };
const resetToken = z.string().min(20).max(200);

export const user = z.object({
  id,
  email: z.email(),
  name: z.string(),
  isGlobalAdmin: z.boolean(),
  acknowledgedTourIds: z.array(z.string()),
  createdAt: timestamp,
});

const me = z.object({ user, teams: z.array(team) });

export const authSession = z.object({
  accessToken: z.string(),
  expiresAt: timestamp,
  refreshToken: z.string(),
  refreshExpiresAt: timestamp,
  user,
  teams: z.array(team),
});

const twoFactorSetup = z.object({
  secret: z.string().describe("Base32 secret for authenticator apps."),
  uri: z.string().describe("otpauth URI for QR codes."),
});

export const signInChallenge = z.discriminatedUnion("purpose", [
  z.object({ purpose: z.literal("sign_in"), challengeToken: z.string(), expiresAt: timestamp }),
  z.object({
    purpose: z.literal("enrollment"),
    challengeToken: z.string(),
    expiresAt: timestamp,
    setup: twoFactorSetup,
  }),
]);

const recoveryCodes = z.object({ recoveryCodes: z.array(z.string()) });

export const twoFactorReplacement = z.object({
  challengeToken: z.string(),
  expiresAt: timestamp,
  setup: twoFactorSetup,
});

export type User = z.infer<typeof user>;
export type AuthSession = z.infer<typeof authSession>;
export type SignInChallenge = z.infer<typeof signInChallenge>;
export type TwoFactorReplacement = z.infer<typeof twoFactorReplacement>;
export type RecoveryCodes = z.infer<typeof recoveryCodes>;

const publicAccess = { access: "public", mcp: "excluded", reason: PUBLIC_REASON } as const;
const sessionAccess = { access: "session", mcp: "excluded", reason: SESSION_REASON } as const;

export const accountContract = {
  register: operation({
    method: "POST",
    path: "/users",
    operationId: "register_user",
    summary: "Create an account",
    description:
      "Creates an account with its first team and returns the challenge to set up two-factor sign-in.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 5, windowMs: MINUTE },
  })
    .input(
      z.object({
        name: personName,
        email,
        password: newPassword,
        acceptedTerms: z.literal(true, { error: "You must accept the Terms of Use" }),
      })
    )
    .output(signInChallenge),
  signIn: operation({
    method: "POST",
    path: "/sessions",
    operationId: "sign_in",
    summary: "Sign in",
    description: "Checks the password and returns the two-factor challenge.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 8, windowMs: MINUTE },
  })
    .input(z.object({ email, password: currentPassword }))
    .output(signInChallenge),
  verifyTwoFactor: operation({
    method: "POST",
    path: "/two-factor-challenges/verify",
    operationId: "verify_two_factor",
    summary: "Finish signing in",
    description: "Answers a sign-in challenge with an authenticator or recovery code.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 10, windowMs: MINUTE },
  })
    .input(z.object(challenge))
    .output(authSession),
  enrollTwoFactor: operation({
    method: "POST",
    path: "/two-factor-challenges/enroll",
    operationId: "enroll_two_factor",
    summary: "Set up two-factor sign-in",
    description:
      "Answers an enrollment challenge with the first authenticator code and returns recovery codes.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 10, windowMs: MINUTE },
  })
    .input(z.object(challenge))
    .output(z.object({ session: authSession, recoveryCodes: z.array(z.string()) })),
  refreshSession: operation({
    method: "POST",
    path: "/sessions/refresh",
    operationId: "refresh_session",
    summary: "Refresh a session",
    description: "Exchanges a refresh token for new session tokens.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 30, windowMs: MINUTE },
  })
    .input(z.object({ refreshToken }))
    .output(authSession),
  signOut: operation({
    method: "POST",
    path: "/sessions/revoke",
    operationId: "sign_out",
    summary: "Sign out",
    description: "Ends the session of a refresh token.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
  })
    .input(z.object({ refreshToken }))
    .output(z.object({ signedOut: z.literal(true) })),
  requestPasswordReset: operation({
    method: "POST",
    path: "/password-resets",
    operationId: "request_password_reset",
    summary: "Request a password reset",
    description: "Emails a reset link when the address belongs to an account.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 5, windowMs: MINUTE },
  })
    .input(z.object({ email }))
    .output(z.object({ accepted: z.literal(true) })),
  inspectPasswordReset: operation({
    method: "POST",
    path: "/password-resets/inspect",
    operationId: "inspect_password_reset",
    summary: "Check a password reset link",
    description: "Returns the account and whether a code is needed to finish the reset.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 20, windowMs: MINUTE },
  })
    .input(z.object({ token: resetToken }))
    .output(z.object({ email: z.email(), twoFactorRequired: z.boolean(), expiresAt: timestamp })),
  completePasswordReset: operation({
    method: "POST",
    path: "/password-resets/complete",
    operationId: "complete_password_reset",
    summary: "Set a new password",
    description: "Sets a new password with a reset link and signs out every session.",
    tag: TAG,
    area: AREA,
    ...publicAccess,
    rateLimit: { limit: 10, windowMs: MINUTE },
  })
    .input(z.object({ token: resetToken, password: newPassword, code: code.optional() }))
    .output(z.object({ completed: z.literal(true) })),
  me: operation({
    method: "GET",
    path: "/me",
    operationId: "get_me",
    summary: "Get your account",
    description: "Returns your profile and the teams you belong to with your role in each.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({}))
    .output(me),
  updateProfile: operation({
    method: "PATCH",
    path: "/me",
    operationId: "update_profile",
    summary: "Update your profile",
    description: "Changes your display name.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ name: personName }))
    .output(user),
  deleteAccount: operation({
    method: "DELETE",
    path: "/me",
    operationId: "delete_account",
    summary: "Delete your account",
    description: "Deletes your account after checking your password.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
    ...sessionAccess,
  })
    .input(z.object({ password: currentPassword }))
    .output(z.void()),
  exportPersonalData: operation({
    method: "GET",
    path: "/personal-data-exports",
    operationId: "export_personal_data",
    summary: "Download your personal data",
    description: "Downloads everything Mimorii stores about you as a JSON file.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
    download: ["application/json"],
  })
    .input(z.object({}))
    .output(download),
  acknowledgeTour: operation({
    method: "POST",
    path: "/tour-acknowledgements",
    operationId: "acknowledge_tour",
    summary: "Mark a tour as seen",
    description: "Records that you finished or skipped a product tour.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
  })
    .input(
      z.object({
        tourId: z
          .string()
          .min(1)
          .max(100)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      })
    )
    .output(user),
  changePassword: operation({
    method: "POST",
    path: "/password-changes",
    operationId: "change_password",
    summary: "Change your password",
    description: "Sets a new password and signs out every session and token.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
  })
    .input(z.object({ currentPassword, newPassword }))
    .output(z.object({ changed: z.literal(true) })),
  twoFactor: operation({
    method: "GET",
    path: "/two-factor-settings",
    operationId: "get_two_factor",
    summary: "Get two-factor status",
    description: "Returns how many recovery codes are left.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
  })
    .input(z.object({}))
    .output(z.object({ recoveryCodesRemaining: z.number().int().min(0) })),
  regenerateRecoveryCodes: operation({
    method: "POST",
    path: "/recovery-codes",
    operationId: "regenerate_recovery_codes",
    summary: "Replace recovery codes",
    description: "Creates new recovery codes; the old ones stop working.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
    rateLimit: { limit: 10, windowMs: MINUTE },
  })
    .input(z.object(stepUp))
    .output(recoveryCodes),
  startTwoFactorReplacement: operation({
    method: "POST",
    path: "/authenticator-replacements",
    operationId: "start_two_factor_replacement",
    summary: "Start replacing the authenticator",
    description: "Returns the setup for a new authenticator after checking password and code.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
    rateLimit: { limit: 10, windowMs: MINUTE },
  })
    .input(z.object(stepUp))
    .output(twoFactorReplacement),
  confirmTwoFactorReplacement: operation({
    method: "POST",
    path: "/authenticator-replacements/confirm",
    operationId: "confirm_two_factor_replacement",
    summary: "Finish replacing the authenticator",
    description:
      "Activates the new authenticator with its first code and signs out your other sessions.",
    tag: TAG,
    area: AREA,
    ...sessionAccess,
    rateLimit: { limit: 10, windowMs: MINUTE },
  })
    .input(z.object(challenge))
    .output(z.object({ replaced: z.literal(true) })),
};
