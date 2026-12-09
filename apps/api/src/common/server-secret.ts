export function serverSecret(): string {
  const configured = process.env.MIMORII_JWT_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("MIMORII_JWT_SECRET must contain at least 32 characters");
  }
  return "mimorii-local-development-secret-change-me";
}
