const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export function publicBaseUrl(): string {
  const parsed = new URL(process.env.MIMORII_PUBLIC_URL ?? "http://localhost:4310");
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("MIMORII_PUBLIC_URL must be an HTTP or HTTPS URL without credentials");
  }
  if (
    process.env.NODE_ENV === "production" &&
    parsed.protocol !== "https:" &&
    !LOOPBACK_HOSTS.includes(parsed.hostname)
  ) {
    throw new Error("MIMORII_PUBLIC_URL must use HTTPS in production");
  }
  return parsed.origin;
}
