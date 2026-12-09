import { describe, expect, it } from "vitest";
import { authReturnPath } from "./auth-page";

describe("authentication return paths", () => {
  it("keeps OAuth consent query parameters on local return paths", () => {
    expect(
      authReturnPath({
        from: "/oauth/consent?request=0c4f3f0e-5b1f-4f61-9d65-6a4f0b6c2a11",
      })
    ).toBe("/oauth/consent?request=0c4f3f0e-5b1f-4f61-9d65-6a4f0b6c2a11");
  });

  it("rejects network paths, backslash paths, and non-string state", () => {
    expect(authReturnPath({ from: "//attacker.example" })).toBe("/app");
    expect(authReturnPath({ from: "/\\attacker.example" })).toBe("/app");
    expect(authReturnPath({ from: "https://attacker.example" })).toBe("/app");
    expect(authReturnPath(null)).toBe("/app");
  });
});
