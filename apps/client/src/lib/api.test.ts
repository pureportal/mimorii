import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, defaultApiUrl, normalizeServerUrl, setServerUrl } from "./api";

describe("server URL configuration", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("normalizes API paths", () => {
    expect(setServerUrl("https://monitor.example.com/")).toBe("https://monitor.example.com/api");
  });

  it("preserves an explicit API path", () => {
    expect(setServerUrl("https://monitor.example.com/mimorii/api")).toBe(
      "https://monitor.example.com/mimorii/api"
    );
  });

  it("uses the Mimorii API instead of the Android WebView origin", () => {
    expect(defaultApiUrl("android-client", new URL("http://tauri.localhost"))).toBe(
      "https://mimorii.app/api"
    );
    expect(() => normalizeServerUrl("http://tauri.localhost/api", "android-client")).toThrow(
      "Enter your Mimorii server URL"
    );
  });

  it("lets the browser set the multipart boundary for FormData", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const body = new FormData();
    body.set("logo", new Blob(["logo"], { type: "image/png" }));

    await api("/teams/team-1", { method: "PATCH", body });

    const request = fetchMock.mock.calls[0]?.[1];
    if (!request) throw new Error("Expected a fetch request");
    expect(new Headers(request.headers).has("content-type")).toBe(false);
  });

  it("does not expire a session for an anonymous unauthorized request", async () => {
    const unauthorized = vi.fn();
    window.addEventListener("mimorii:unauthorized", unauthorized);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: "Sign in required" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      )
    );

    await expect(api("/dashboards/private")).rejects.toThrow("Sign in required");
    expect(unauthorized).not.toHaveBeenCalled();
    window.removeEventListener("mimorii:unauthorized", unauthorized);
  });

  it("replaces raw JSON parser failures with a recoverable server error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<!doctype html><title>Not the API</title>", {
          status: 200,
          headers: { "content-type": "text/html" },
        })
      )
    );

    await expect(api("/v1/me")).rejects.toThrow(
      "Server returned an invalid response. Check the server URL."
    );
  });

  it("sends the session cookie with same-origin requests", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/v1/me");

    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe("same-origin");
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).has("authorization")).toBe(false);
  });

  it("reports the methods a step-up accepts", async () => {
    const methods = { passkey: true, password: true, email: false };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "step_up_required", methods }, 403))
    );

    const failure = await api("/v1/access-tokens", { method: "POST" }).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).stepUp).toEqual(methods);
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
