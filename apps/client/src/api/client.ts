import createFetchClient, { type Middleware } from "openapi-fetch";
import createQueryClient from "openapi-react-query";
import { apiError, getServerUrl, sessionFetch } from "../lib/api";
import type { operations, paths } from "./generated/schema";

type IncidentPage = operations["search_incidents"]["responses"][200]["content"]["application/json"];

export type Incident = operations["get_incident"]["responses"][200]["content"]["application/json"];
export type IncidentListItem = IncidentPage["items"][number];
export type MaintenanceWindow =
  operations["get_maintenance_window"]["responses"][200]["content"]["application/json"];
export type Objective =
  operations["update_objective"]["responses"][200]["content"]["application/json"];

const failures: Middleware = {
  async onResponse({ response }) {
    if (!response.ok) throw await apiError(response);
    return undefined;
  },
};

function createApi(serverUrl: string) {
  const client = createFetchClient<paths>({ baseUrl: `${serverUrl}/v1`, fetch: sessionFetch });
  client.use(failures);
  return { client, query: createQueryClient(client) };
}

let current: { serverUrl: string; api: ReturnType<typeof createApi> } | null = null;

export function mimoriiApi(): ReturnType<typeof createApi> {
  const serverUrl = getServerUrl();
  if (current?.serverUrl !== serverUrl) current = { serverUrl, api: createApi(serverUrl) };
  return current.api;
}

export function detailedIncidents(page: IncidentPage): Incident[] {
  return page.items.filter((item): item is Incident => "updates" in item);
}
