import {
  cursorQuery,
  entity,
  id,
  operation,
  page,
  responseFormat,
  timestamp,
  title,
} from "@pureportal/api";
import {
  agentKinds,
  agentStatuses,
  appKinds,
  imageAssetMaxBytes,
  imageAssetMimeTypes,
  monitorStatuses,
  resourceKinds,
  resourceMetricNames,
} from "@mimorii/contracts";
import * as z from "zod";
import { checkConfigs } from "./check-config.js";
import { snakeEnum, teamId, untrustedText } from "./shared.js";

const TAG = "Resources";
const AREA = "monitoring";
const FIND = "Find resources with search_resources.";

const resourceFields = {
  teamId: id,
  kind: z.enum(resourceKinds),
  app: snakeEnum(appKinds).nullable(),
  status: z.enum(monitorStatuses),
  checksPassing: z.number().int().min(0),
  checksTotal: z.number().int().min(0),
  inMaintenance: z.boolean(),
};

export const resourceSummary = entity(resourceFields);

export const resource = entity({
  ...resourceFields,
  description: untrustedText(500).nullable(),
  tags: z.array(z.string().max(32)).max(12),
  logQuery: z.string().max(2_000).nullable(),
  agent: z
    .object({
      id,
      kind: z.enum(agentKinds),
      status: z.enum(agentStatuses),
      platform: z.string().max(200).nullable(),
      version: z.string().max(100).nullable(),
      lastSeenAt: timestamp.nullable(),
    })
    .nullable(),
  problems: z.array(
    z.object({
      source: z.enum(["check", "heartbeat"]),
      id,
      name: z.string().max(200),
      status: z.enum(["down", "degraded"]),
      message: untrustedText(2_000).nullable(),
    })
  ),
  lastCheckedAt: timestamp.nullable(),
  imageUpdatedAt: timestamp.nullable(),
});

const suggestedCheckFields = { title: z.string().max(100), intervalSeconds: z.number().int() };

const suggestedCheck = z.discriminatedUnion("type", [
  z.object({
    ...suggestedCheckFields,
    type: z.literal("http"),
    config: checkConfigs.http.omit({ jsonAssertions: true }),
  }),
  z.object({ ...suggestedCheckFields, type: z.literal("tls"), config: checkConfigs.tls }),
  z.object({ ...suggestedCheckFields, type: z.literal("domain"), config: checkConfigs.domain }),
]);

export const websiteDiscovery = z.object({
  url: z.url(),
  title: untrustedText(200),
  description: untrustedText(500).nullable(),
  icon: z.string().nullable().describe("The site's icon as a PNG data URL."),
  reachable: z.boolean(),
  checks: z.array(suggestedCheck).describe("Checks to pass to create_check for this site."),
});

export const technology = z.object({
  id,
  resourceId: id,
  name: untrustedText(200),
  category: z.enum(["runtime", "framework", "database", "proxy", "container", "protocol", "other"]),
  version: untrustedText(100).nullable(),
  source: z.enum(["http", "agent"]),
  lastSeenAt: timestamp,
});

export const metricSeries = z.object({
  metric: snakeEnum(resourceMetricNames),
  points: z.array(z.object({ observedAt: timestamp, value: z.number() })),
});

const resourceSettings = {
  title: title.max(100),
  kind: z.enum(resourceKinds),
  description: z.string().max(500).optional(),
  tags: z.array(z.string().max(32)).max(12).optional(),
  logQuery: z
    .string()
    .max(2_000)
    .nullable()
    .optional()
    .describe("Log query that selects this resource's log streams by label."),
};

const createResourceInput = z.object({ teamId, ...resourceSettings });
const updateResourceInput = z.object({
  resourceId: id,
  ...z.object(resourceSettings).partial().shape,
});

export const faviconRefresh = z.object({
  status: z.enum(["updated", "queued"]),
  imageUpdatedAt: timestamp.nullable(),
});

export type WebsiteDiscovery = z.infer<typeof websiteDiscovery>;
export type Technology = z.infer<typeof technology>;
export type FaviconRefresh = z.infer<typeof faviconRefresh>;
export type ResourceSettings = Omit<z.infer<typeof createResourceInput>, "teamId">;
export type ResourceChanges = Omit<z.infer<typeof updateResourceInput>, "resourceId">;

const resourceImage = z
  .file()
  .mime([...imageAssetMimeTypes])
  .max(imageAssetMaxBytes);

export const resourcesContract = {
  search: operation({
    method: "GET",
    path: "/resources",
    operationId: "search_resources",
    summary: "Search resources",
    description:
      "Lists a team's monitored resources (hosts, devices and services) with their health, by name. Filter by kind or by words in the name.",
    tag: TAG,
    area: AREA,
    mcp: "tool",
    synonyms: ["servers", "hosts", "devices", "services", "websites"],
  })
    .input(
      z.object({
        teamId,
        kind: z.enum(resourceKinds).optional(),
        query: z.string().max(200).optional(),
        ...cursorQuery,
        responseFormat,
      })
    )
    .output(page(z.union([resource, resourceSummary]))),
  get: operation({
    method: "GET",
    path: "/resources/{resourceId}",
    operationId: "get_resource",
    summary: "Get a resource",
    description: `Reads one resource with its health, current problems, agent and tags. ${FIND}`,
    tag: TAG,
    area: AREA,
    mcp: "tool",
  })
    .input(z.object({ resourceId: id }))
    .output(resource),
  create: operation({
    method: "POST",
    path: "/resources",
    operationId: "create_resource",
    summary: "Create a resource",
    description:
      "Adds a host, device or service to monitor. Add checks to it with create_check and heartbeats with create_heartbeat.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    synonyms: ["add server", "add website"],
  })
    .input(createResourceInput)
    .output(resource),
  update: operation({
    method: "PATCH",
    path: "/resources/{resourceId}",
    operationId: "update_resource",
    summary: "Update a resource",
    description: "Changes a resource's name, kind, description, tags or log query.",
    tag: TAG,
    area: AREA,
  })
    .input(updateResourceInput)
    .output(resource),
  remove: operation({
    method: "DELETE",
    path: "/resources/{resourceId}",
    operationId: "delete_resource",
    summary: "Delete a resource",
    description: "Deletes a resource with its checks, heartbeats and history.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ resourceId: id }))
    .output(z.void()),
  discover: operation({
    method: "POST",
    path: "/resources/discover",
    operationId: "discover_resources",
    summary: "Inspect a website",
    description:
      "Opens a website and suggests a name, icon and checks for monitoring it. Nothing is saved.",
    tag: TAG,
    area: AREA,
    openWorld: true,
    synonyms: ["monitor a website", "scan URL"],
  })
    .input(z.object({ teamId, url: z.string().min(1).max(2_048) }))
    .output(websiteDiscovery),
  metrics: operation({
    method: "GET",
    path: "/resources/{resourceId}/metrics",
    operationId: "get_resource_metrics",
    summary: "Get resource metrics",
    description: `Reads a resource's CPU, memory, storage, battery and network samples between from and to (default the last 24 hours, at most 90 days). ${FIND}`,
    tag: TAG,
    area: AREA,
    synonyms: ["telemetry", "cpu usage", "memory usage", "battery"],
  })
    .input(z.object({ resourceId: id, from: timestamp.optional(), to: timestamp.optional() }))
    .output(z.object({ from: timestamp, to: timestamp, series: z.array(metricSeries) })),
  image: operation({
    method: "GET",
    path: "/resources/{resourceId}/image",
    operationId: "get_resource_image",
    summary: "Get a resource image",
    description: "Reads the resource's image as PNG.",
    tag: TAG,
    area: AREA,
    mcp: "excluded",
    reason: "Binary image",
  })
    .input(z.object({ resourceId: id }))
    .output(z.file().mime(["image/png"])),
  replaceImage: operation({
    method: "POST",
    path: "/resources/{resourceId}/image",
    operationId: "replace_resource_image",
    summary: "Replace a resource image",
    description: "Uploads a PNG, JPEG, WebP or GIF image of up to 5 MB for the resource.",
    tag: TAG,
    area: AREA,
    mcp: "excluded",
    reason: "Binary image upload",
  })
    .input(z.object({ resourceId: id, image: resourceImage }))
    .output(z.object({ imageUpdatedAt: timestamp })),
  refreshFavicon: operation({
    method: "POST",
    path: "/resources/{resourceId}/refresh-favicon",
    operationId: "refresh_resource_favicon",
    summary: "Refresh a resource icon",
    description:
      "Fetches the website icon for a resource again. Resources behind a desktop agent are queued for the agent.",
    tag: TAG,
    area: AREA,
    openWorld: true,
  })
    .input(z.object({ resourceId: id }))
    .output(faviconRefresh),
  technologies: operation({
    method: "GET",
    path: "/resources/{resourceId}/technologies",
    operationId: "list_resource_technologies",
    summary: "List resource technologies",
    description: `Lists the runtimes, frameworks, databases and proxies seen on a resource, with versions. ${FIND}`,
    tag: TAG,
    area: AREA,
    synonyms: ["tech stack", "software versions"],
  })
    .input(z.object({ resourceId: id, ...cursorQuery }))
    .output(page(technology)),
};
