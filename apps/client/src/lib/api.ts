import type { Methods } from "@pureportal/auth-react";
import { nativeFetch } from "./native-sign-in";
import { applicationRuntime, type ApplicationRuntime } from "./runtime";

const DEFAULT_API_URL =
  import.meta.env.VITE_API_URL?.trim() || defaultApiUrl(applicationRuntime, window.location);
const SERVER_KEY = "mimorii.server";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly stepUp?: Methods
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function getServerUrl(): string {
  if (applicationRuntime !== "android-client") return DEFAULT_API_URL;
  const stored = localStorage.getItem(SERVER_KEY);
  if (!stored) return DEFAULT_API_URL;
  if (isInternalTauriUrl(stored)) {
    localStorage.removeItem(SERVER_KEY);
    return DEFAULT_API_URL;
  }
  return stored;
}

export function mcpServerUrl(): string {
  return new URL("/mcp", getServerUrl()).href;
}

export function setServerUrl(value: string): string {
  const normalized = normalizeServerUrl(value, applicationRuntime);
  localStorage.setItem(SERVER_KEY, normalized);
  return normalized;
}

export function defaultApiUrl(
  runtime: ApplicationRuntime,
  location: Pick<Location, "origin" | "protocol">
): string {
  if (runtime === "android-client") return "https://mimorii.app/api";
  return location.protocol === "tauri:" ? "http://localhost:4310/api" : `${location.origin}/api`;
}

export function normalizeServerUrl(value: string, runtime: ApplicationRuntime): string {
  const parsed = new URL(value.trim());
  if (!new Set(["http:", "https:"]).has(parsed.protocol))
    throw new Error("Server must use HTTP or HTTPS");
  if (runtime === "android-client" && parsed.hostname === "tauri.localhost") {
    throw new Error("Enter your Mimorii server URL");
  }
  parsed.pathname = parsed.pathname.replace(/\/$/, "");
  if (!parsed.pathname.endsWith("/api"))
    parsed.pathname = `${parsed.pathname}/api`.replace(/\/+/g, "/");
  return parsed.toString().replace(/\/$/, "");
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await authenticatedFetch(`${getServerUrl()}${path}`, options);
  if (!response.ok) throw await apiError(response);
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(
      response.status,
      "Server returned an invalid response. Check the server URL."
    );
  }
}

export async function apiBlob(path: string, options: RequestInit = {}): Promise<Blob> {
  const response = await authenticatedFetch(`${getServerUrl()}${path}`, options);
  if (!response.ok) throw await apiError(response);
  return response.blob();
}

export function jsonBody(value: unknown): Pick<RequestInit, "body"> {
  return { body: JSON.stringify(value) };
}

function isInternalTauriUrl(value: string): boolean {
  try {
    return new URL(value).hostname === "tauri.localhost";
  } catch {
    return false;
  }
}

export async function sessionFetch(request: Request): Promise<Response> {
  const body =
    request.method === "GET" || request.method === "HEAD" ? undefined : await request.text();
  return authenticatedFetch(request.url, {
    method: request.method,
    headers: request.headers,
    body,
    signal: request.signal,
  });
}

async function authenticatedFetch(url: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  if (applicationRuntime === "android-client" && !headers.has("authorization")) {
    return nativeFetch(getServerUrl(), url, { ...options, headers });
  }
  return fetch(url, { ...options, headers, credentials: "same-origin" });
}

export async function apiError(response: Response): Promise<ApiError> {
  let message = response.status === 401 ? "Sign in required" : "Request failed";
  try {
    const body = (await response.json()) as {
      detail?: string;
      message?: string | string[];
      error?: string;
      error_description?: string;
      methods?: Methods;
    };
    if (body.error === "step_up_required" && body.methods) {
      return new ApiError(response.status, "Confirm it's you", body.methods);
    }
    if (body.detail) message = body.detail;
    else if (Array.isArray(body.message)) message = body.message[0] ?? message;
    else if (body.message) message = body.message;
    else if (body.error_description) message = body.error_description;
  } catch {
    message = response.statusText || message;
  }
  return new ApiError(response.status, message);
}
