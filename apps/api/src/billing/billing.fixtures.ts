import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import {
  HubClient,
  LicenceClient,
  type LicenceStorage,
  type PublicLicenceKey,
  type StoredLicence,
} from "@pureportal/billing";
import { billingApp } from "@pureportal/billing-catalog";
import { vi } from "vitest";
import { BILLING_APP, BillingService } from "./billing.service.js";

export const HUB_URL = "https://account.pureportal.test";

const keyId = "test-mimorii";
const keyPair = generateKeyPairSync("ed25519");
const licenceKey: PublicLicenceKey = {
  kty: "OKP",
  crv: "Ed25519",
  kid: keyId,
  x: (keyPair.publicKey.export({ format: "jwk" }) as { x: string }).x,
};

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function signLicence(
  holderId: string,
  plan: "free" | "plus",
  expiresInSeconds: number
): string {
  const now = Math.floor(Date.now() / 1000);
  const app = billingApp(BILLING_APP);
  const plus = app.plans.plus!;
  const claims = {
    iss: new URL(HUB_URL).origin,
    aud: BILLING_APP,
    sub: holderId,
    plan,
    ent: plan === "plus" ? [...plus.entitlements] : [],
    lim: plan === "plus" ? { ...plus.limits } : { ...app.freeLimits },
    src: "purchase",
    ch: "web",
    paid_through: null,
    iat: now - 60,
    nbf: now - 60,
    exp: now + expiresInSeconds,
    jti: `lt_${randomUUID()}`,
  };
  const input = `${encode({ alg: "EdDSA", typ: "pp-licence+jwt", kid: keyId })}.${encode(claims)}`;
  return `${input}.${sign(null, Buffer.from(input), keyPair.privateKey).toString("base64url")}`;
}

export function memoryStorage(initial: StoredLicence | null = null) {
  const storage = {
    value: initial,
    async load() {
      return storage.value;
    },
    async save(licence: StoredLicence) {
      storage.value = licence;
    },
    async clear() {
      storage.value = null;
    },
  };
  return storage satisfies LicenceStorage;
}

export function plusLicence(expiresInSeconds = 86_400): StoredLicence {
  const holderId = `hld_${randomUUID()}`;
  return {
    holderId,
    credential: "credential-1",
    token: signLicence(holderId, "plus", expiresInSeconds),
  };
}

interface Intent {
  id: string;
  offerId: string;
  status: "open" | "completed";
}

export class FakeHub {
  down = false;
  plan: "free" | "plus" = "free";
  readonly intents = new Map<string, Intent>();
  readonly requests: string[] = [];
  private credential: string | null = null;
  private holderId: string | null = null;

  readonly fetch = async (request: Request): Promise<Response> => {
    if (this.down) throw new TypeError("fetch failed");
    const path = new URL(request.url).pathname.replace(/^\/api\/v1/, "");
    this.requests.push(`${request.method} ${path}`);
    if (request.method === "POST" && path === "/holders/register") {
      this.holderId = `hld_${randomUUID()}`;
      this.credential = randomUUID();
      return json(201, { holderId: this.holderId, credential: this.credential });
    }
    const authorization = request.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!this.credential || authorization !== this.credential) {
      return json(401, { code: "unauthorized", reason: "credential_invalid", detail: "Invalid" });
    }
    if (request.method === "POST" && path === `/holders/${this.holderId}/token`) {
      this.credential = randomUUID();
      return json(200, {
        token: signLicence(this.holderId!, this.plan, 86_400),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        plan: this.plan,
        credential: this.credential,
      });
    }
    if (request.method === "POST" && path === "/checkout-intents") {
      const body = (await request.json()) as { offerId: string };
      const intent: Intent = { id: `ci_${randomUUID()}`, offerId: body.offerId, status: "open" };
      this.intents.set(intent.id, intent);
      return json(201, this.intent(intent));
    }
    const intentMatch = /^\/checkout-intents\/([^/]+)$/.exec(path);
    if (request.method === "GET" && intentMatch) {
      const intent = this.intents.get(decodeURIComponent(intentMatch[1]!));
      return intent ? json(200, this.intent(intent)) : json(404, { code: "not_found" });
    }
    if (request.method === "POST" && path === `/holders/${this.holderId}/link-requests`) {
      return json(201, {
        url: `${HUB_URL}/restore?request=lr_1`,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
    }
    if (request.method === "POST" && path === "/stores/google-play/purchase-ids") {
      return json(201, {
        obfuscatedAccountId: "account-hash",
        obfuscatedProfileId: "binding-hash",
        binding: "binding-1",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      });
    }
    return json(404, { code: "not_found", detail: `${request.method} ${path}` });
  };

  complete(intentId: string): void {
    this.intents.get(intentId)!.status = "completed";
    this.plan = "plus";
  }

  private intent(intent: Intent) {
    return {
      id: intent.id,
      url: `${HUB_URL}/checkout/${intent.id}`,
      status: intent.status,
      refusal: null,
      offerId: intent.offerId,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    };
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function billingService(
  options: { storage?: LicenceStorage; hub?: FakeHub } = {}
): BillingService {
  const hub = options.hub ?? new FakeHub();
  return new BillingService(
    new LicenceClient({
      app: BILLING_APP,
      holderType: "installation",
      name: "mimorii.test",
      channel: "web",
      environment: "test",
      storage: options.storage ?? memoryStorage(),
      hub: new HubClient({ url: HUB_URL, fetch: hub.fetch }),
      keys: [licenceKey],
    })
  );
}

export function grantPlus(): void {
  const plus = billingApp(BILLING_APP).plans.plus!;
  vi.spyOn(BillingService.prototype, "snapshot").mockResolvedValue({
    app: BILLING_APP,
    plan: "plus",
    entitlements: plus.entitlements,
    limits: plus.limits,
    seats: 1,
    validUntil: null,
  });
}
