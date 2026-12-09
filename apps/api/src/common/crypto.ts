import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

export function createSecret(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function verifySecret(secret: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashSecret(secret), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function encryptConfiguration(value: unknown): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", configurationKey(), nonce);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [nonce, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString("base64url"))
    .join(".");
}

export function decryptConfiguration<T>(value: string): T {
  const [nonceValue, tagValue, encryptedValue] = value.split(".");
  if (!nonceValue || !tagValue || !encryptedValue) throw new Error("Configuration is invalid");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    configurationKey(),
    Buffer.from(nonceValue, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64url")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8")) as T;
}

function configurationKey(): Buffer {
  const secret = process.env.MIMORII_JWT_SECRET ?? "mimorii-local-development-secret-change-me";
  return createHash("sha256").update(`configuration:${secret}`).digest();
}

export function createSignedReference(prefix: string, id: string): string {
  const signature = createHmac("sha256", configurationKey())
    .update(`${prefix}:${id}`)
    .digest("base64url");
  return `${id}.${signature}`;
}

export function verifySignedReference(prefix: string, value: string): string | null {
  const separator = value.lastIndexOf(".");
  if (separator < 1) return null;
  const id = value.slice(0, separator);
  const provided = Buffer.from(value.slice(separator + 1), "base64url");
  const expected = createHmac("sha256", configurationKey()).update(`${prefix}:${id}`).digest();
  return provided.length === expected.length && timingSafeEqual(provided, expected) ? id : null;
}
