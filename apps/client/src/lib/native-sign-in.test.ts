import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { nativeFetch } from "./native-sign-in";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("shares one refresh per server without sharing credentials between servers", async () => {
  const first = "https://first.example/api";
  const second = "https://second.example/api";
  vi.mocked(invoke).mockResolvedValue({ token: "fixture-refresh" });
  const transport = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname === "/oauth/token") {
      return Response.json({ access_token: url.hostname });
    }
    return new Response(new Headers(init?.headers).get("authorization"));
  });
  vi.stubGlobal("fetch", transport);

  const responses = await Promise.all(
    [first, second, first].map((server) =>
      nativeFetch(server, `${server}/v1/me`, { headers: new Headers() }).then((res) => res.text())
    )
  );
  expect(responses).toEqual([
    "Bearer first.example",
    "Bearer second.example",
    "Bearer first.example",
  ]);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(transport.mock.calls.every(([, init]) => init?.redirect === "error")).toBe(true);
});

it.each(["https://previous.example/team/api/v1/me", "https://shared.example/team/api-other/v1/me"])(
  "rejects a request outside the configured API before reading credentials: %s",
  async (url) => {
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    await expect(
      nativeFetch("https://shared.example/team/api", url, { headers: new Headers() })
    ).rejects.toThrow("outside the selected Mimorii API");
    expect(invoke).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  }
);
