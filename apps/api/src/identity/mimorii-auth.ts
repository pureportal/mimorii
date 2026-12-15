import { termsVersion } from "@mimorii/contracts";
import {
  createAuth,
  pwnedPasswordsCheck,
  type Auth,
  type AuthHooks,
  type AuthUser,
  type ConnectedAppsSource,
  type Theme,
} from "@pureportal/auth";
import type { Pool } from "pg";
import { publicBaseUrl } from "../common/public-url.js";
import { serverSecret } from "../common/server-secret.js";
import { TITLE } from "../contract/index.js";
import { SLUG } from "../contract/shared.js";

export const ACTION_PAGE_PATH = "/sign-in/action";

const THEME: Theme = {
  logoUrl: null,
  accent: "#a892ff",
  foreground: "#17152f",
  background: "#f8f6f1",
  radius: "0.75rem",
  fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
};

export function createMimoriiAuth(options: {
  pool: Pool;
  connectedApps?: ConnectedAppsSource;
  hooks?: AuthHooks;
  isInstanceAdmin?: (user: AuthUser) => Promise<boolean>;
}): Auth {
  const origin = publicBaseUrl();
  const { protocol, hostname } = new URL(origin);
  return createAuth({
    appName: TITLE,
    slug: SLUG,
    publicOrigin: origin,
    pool: options.pool,
    secret: serverSecret(),
    kind: "consumer",
    methods: {
      passkey: protocol === "https:" || hostname === "localhost",
      email: true,
      password: true,
    },
    breachCheck: process.env.MIMORII_PASSWORD_BREACH_CHECK === "off" ? null : pwnedPasswordsCheck(),
    legalVersions: { terms: termsVersion, privacy: termsVersion },
    theme: THEME,
    actionPagePath: ACTION_PAGE_PATH,
    ...(options.connectedApps ? { connectedApps: options.connectedApps } : {}),
    federation: {
      privateNetwork: process.env.MIMORII_SIGN_IN_PRIVATE_NETWORK === "true",
      pureportal: {},
    },
    ...(options.hooks ? { hooks: options.hooks } : {}),
    ...(options.isInstanceAdmin ? { isInstanceAdmin: options.isInstanceAdmin } : {}),
  });
}
