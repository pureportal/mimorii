import { invoke } from "@tauri-apps/api/core";

export const ANDROID_CLIENT_ID = "https://mimorii.app/oauth/android-client.json";
const REDIRECT_URI = "app.mimorii.client:/oauth/callback";
const SCOPE = "mcp:read mcp:write";

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
}

let accessToken: { server: string; value: string } | null = null;
const pendingRefresh = new Map<string, Promise<string | null>>();

function serverRoot(serverUrl: string): string {
  return serverUrl.replace(/\/api$/, "");
}

function randomValue(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

async function requestTokens(serverUrl: string, parameters: Record<string, string>) {
  const root = serverRoot(serverUrl);
  const response = await fetch(`${root}/oauth/token`, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: ANDROID_CLIENT_ID,
      resource: `${root}/mcp`,
      ...parameters,
    }),
  });
  if (!response.ok) return null;
  return (await response.json()) as TokenResponse;
}

async function keep(serverUrl: string, tokens: TokenResponse): Promise<string> {
  if (tokens.refresh_token) {
    await invoke("plugin:native-sign-in|save_refresh_token", {
      server: serverUrl,
      token: tokens.refresh_token,
    });
  }
  accessToken = { server: serverUrl, value: tokens.access_token };
  return tokens.access_token;
}

export async function signInWithBrowser(serverUrl: string): Promise<void> {
  const root = serverRoot(serverUrl);
  const verifier = randomValue();
  const state = randomValue();
  const authorize = new URL(`${root}/oauth/authorize`);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: ANDROID_CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    state,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: "S256",
    resource: `${root}/mcp`,
  }).toString();
  const { url } = await invoke<{ url: string }>("plugin:native-sign-in|authorize", {
    url: authorize.href,
  });
  const callback = new URL(url);
  if (callback.searchParams.get("state") !== state) throw new Error("Sign-in was interrupted");
  const code = callback.searchParams.get("code");
  if (!code) throw new Error(callback.searchParams.get("error_description") ?? "Sign-in failed");
  const tokens = await requestTokens(serverUrl, {
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });
  if (!tokens) throw new Error("Sign-in failed");
  await keep(serverUrl, tokens);
}

async function refreshAccessToken(serverUrl: string): Promise<string | null> {
  const { token } = await invoke<{ token: string | null }>(
    "plugin:native-sign-in|load_refresh_token",
    { server: serverUrl }
  );
  if (!token) return null;
  const tokens = await requestTokens(serverUrl, {
    grant_type: "refresh_token",
    refresh_token: token,
  });
  if (!tokens) {
    await invoke("plugin:native-sign-in|clear_refresh_token", { server: serverUrl });
    return null;
  }
  return keep(serverUrl, tokens);
}

function freshAccessToken(serverUrl: string): Promise<string | null> {
  const pending = pendingRefresh.get(serverUrl);
  if (pending) return pending;
  const refresh = refreshAccessToken(serverUrl).finally(() => {
    pendingRefresh.delete(serverUrl);
  });
  pendingRefresh.set(serverUrl, refresh);
  return refresh;
}

export async function nativeFetch(
  serverUrl: string,
  url: string,
  init: RequestInit & { headers: Headers }
): Promise<Response> {
  const api = new URL(serverUrl);
  const target = new URL(url);
  if (
    target.origin !== api.origin ||
    (target.pathname !== api.pathname && !target.pathname.startsWith(`${api.pathname}/`))
  ) {
    throw new Error("Request is outside the selected Mimorii API");
  }
  const send = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set("authorization", `Bearer ${token}`);
    return fetch(url, { ...init, headers, redirect: "error" });
  };
  const current = accessToken?.server === serverUrl ? accessToken.value : null;
  const response = await send(current ?? (await freshAccessToken(serverUrl)));
  if (response.status !== 401) return response;
  const refreshed = await freshAccessToken(serverUrl);
  return refreshed ? send(refreshed) : response;
}

export async function signOutNative(serverUrl: string): Promise<void> {
  accessToken = null;
  const { token } = await invoke<{ token: string | null }>(
    "plugin:native-sign-in|load_refresh_token",
    { server: serverUrl }
  );
  await invoke("plugin:native-sign-in|clear_refresh_token", { server: serverUrl });
  if (!token) return;
  await fetch(`${serverRoot(serverUrl)}/oauth/revoke`, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token, client_id: ANDROID_CLIENT_ID }),
  });
}
