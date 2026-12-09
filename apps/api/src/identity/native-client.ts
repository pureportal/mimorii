import type { ClientDocumentFetcher } from "@pureportal/oauth";

export const ANDROID_CLIENT_ID = "https://mimorii.app/oauth/android-client.json";
export const ANDROID_REDIRECT_URI = "app.mimorii.client:/oauth/callback";

const ANDROID_CLIENT_DOCUMENT = {
  client_id: ANDROID_CLIENT_ID,
  client_name: "Mimorii for Android",
  client_uri: "https://mimorii.app",
  redirect_uris: [ANDROID_REDIRECT_URI],
  application_type: "native",
  token_endpoint_auth_method: "none",
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  scope: "mcp:read mcp:write",
};

export function withAndroidClient(fetchRemote: ClientDocumentFetcher): ClientDocumentFetcher {
  return async (url) => {
    if (url !== ANDROID_CLIENT_ID) return fetchRemote(url);
    return {
      status: 200,
      headers: new Headers({
        "content-type": "application/json",
        "cache-control": "max-age=86400",
      }),
      body: new TextEncoder().encode(JSON.stringify(ANDROID_CLIENT_DOCUMENT)),
    };
  };
}
