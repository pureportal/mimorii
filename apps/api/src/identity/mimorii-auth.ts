import { createPrivateKey } from "node:crypto";
import { termsVersion } from "@mimorii/contracts";
import {
  createAuth,
  pwnedPasswordsCheck,
  type Auth,
  type AuthHooks,
  type ClientAssertionKey,
  type FederationOptions,
  type Mailer,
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

function pureportalFederation(): Pick<FederationOptions, "pureportal" | "clientAssertionKey"> {
  const clientId = process.env.MIMORII_PUREPORTAL_ID_CLIENT_ID?.trim();
  const keyId = process.env.MIMORII_PUREPORTAL_ID_KEY_ID?.trim();
  const privateKey = process.env.MIMORII_PUREPORTAL_ID_PRIVATE_KEY?.trim();
  if (!clientId || !keyId || !privateKey) return {};
  const clientAssertionKey: ClientAssertionKey = {
    kid: keyId,
    alg: "EdDSA",
    privateJwk: createPrivateKey(privateKey).export({
      format: "jwk",
    }) as ClientAssertionKey["privateJwk"],
  };
  const issuer = process.env.MIMORII_PUREPORTAL_ID_ISSUER?.trim();
  return { clientAssertionKey, pureportal: { clientId, ...(issuer ? { issuer } : {}) } };
}

export function createMimoriiAuth(options: {
  pool: Pool;
  mailer: Mailer | null;
  registrationOpen: boolean;
  hooks?: AuthHooks;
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
      email: options.mailer !== null,
      password: true,
    },
    registration: options.registrationOpen ? "open" : "closed",
    mailer: options.mailer,
    breachCheck: process.env.MIMORII_PASSWORD_BREACH_CHECK === "off" ? null : pwnedPasswordsCheck(),
    legalVersions: { terms: termsVersion, privacy: termsVersion },
    theme: THEME,
    actionPagePath: ACTION_PAGE_PATH,
    federation: {
      privateNetwork: process.env.MIMORII_SIGN_IN_PRIVATE_NETWORK === "true",
      ...pureportalFederation(),
    },
    ...(options.hooks ? { hooks: options.hooks } : {}),
  });
}
