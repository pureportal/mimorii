import { afterEach, describe, expect, it, vi } from "vitest";
import { publicBaseUrl } from "./public-url.js";

afterEach(() => vi.unstubAllEnvs());

describe("publicBaseUrl", () => {
  it("normalizes the configured origin", () => {
    vi.stubEnv("MIMORII_PUBLIC_URL", "https://Mimorii.Example:8443/");
    expect(publicBaseUrl()).toBe("https://mimorii.example:8443");
  });

  it("requires HTTPS for non-loopback production origins", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MIMORII_PUBLIC_URL", "http://mimorii.example");
    expect(() => publicBaseUrl()).toThrow("must use HTTPS");

    vi.stubEnv("MIMORII_PUBLIC_URL", "http://127.0.0.1:4310");
    expect(publicBaseUrl()).toBe("http://127.0.0.1:4310");
  });

  it("rejects credentials and query or fragment components", () => {
    for (const value of [
      "https://user@mimorii.example",
      "https://mimorii.example?tenant=one",
      "https://mimorii.example#oauth",
    ]) {
      vi.stubEnv("MIMORII_PUBLIC_URL", value);
      expect(() => publicBaseUrl()).toThrow();
    }
  });
});
