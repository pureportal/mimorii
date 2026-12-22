import {
  incidentImpacts,
  incidentStatuses,
  maintenanceRecurrences,
  monitorStatuses,
} from "@mimorii/contracts";
import { cursorQuery, entity, id, operation, page, timestamp, title } from "@pureportal/api";
import * as z from "zod";
import { teamId, teamQuery, untrustedText } from "./shared.js";

const TAG = "Status pages";
const AREA = "status-pages";
const PUBLIC_REASON = "Visitors of public status pages use it without an account";

const statusPageId = id.describe("Status page ID. Find status pages with list_status_pages.");
const subscriberId = id.describe(
  "Subscriber ID. Find subscribers with list_status_page_subscribers."
);

export const statusPage = entity({
  teamId,
  slug: z.string(),
  publicUrl: z.url().describe("Address of the public page."),
  published: z.boolean(),
  showUptime: z.boolean(),
  description: untrustedText(280),
  accentColor: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  showLogo: z.boolean(),
  resourceIds: z.array(id),
  subscriberCount: z.number().int().min(0).describe("Verified email subscribers."),
});

export const statusPageSubscriber = z.object({
  id,
  email: untrustedText(320),
  status: z.enum(["pending", "verified"]),
  verifiedAt: timestamp.nullable(),
  createdAt: timestamp,
});

const publicStatusPage = z.object({
  id,
  title: z.string(),
  slug: z.string(),
  state: z.enum(["operational", "degraded", "outage", "maintenance"]),
  description: untrustedText(280),
  accentColor: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  logoUrl: z.url().nullable(),
  showUptime: z.boolean(),
  subscriptionsEnabled: z.boolean(),
  components: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.enum([...monitorStatuses, "maintenance"]),
      uptime30d: z.number().nullable(),
      dailyUptime: z.array(z.object({ date: z.iso.date(), uptime: z.number().nullable() })),
    })
  ),
  incidents: z.array(
    z.object({
      id,
      title: z.string(),
      impact: z.enum(incidentImpacts),
      status: z.enum(incidentStatuses),
      startedAt: timestamp,
      resolvedAt: timestamp.nullable(),
      resources: z.array(z.string()),
      updates: z.array(
        z.object({
          id,
          status: z.enum(incidentStatuses),
          message: z.string(),
          createdAt: timestamp,
        })
      ),
    })
  ),
  maintenance: z.array(
    z.object({
      id,
      title: z.string(),
      startsAt: timestamp,
      endsAt: timestamp,
      recurrence: z.enum(maintenanceRecurrences),
      status: z.enum(["scheduled", "active", "completed", "cancelled"]),
      nextStartsAt: timestamp.nullable(),
      nextEndsAt: timestamp.nullable(),
      resources: z.array(z.string()),
    })
  ),
  updatedAt: timestamp,
});

const pageSettings = {
  slug: z
    .string()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .describe("Lowercase words joined by hyphens; part of the public address."),
  resourceIds: z.array(id).min(1).max(200),
  published: z.boolean(),
  showUptime: z.boolean(),
  description: z.string().max(280),
  accentColor: z
    .string()
    .max(7)
    .regex(/^#[0-9a-f]{6}$/, "Use a hex color such as #ff7a90")
    .nullable(),
  websiteUrl: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .nullable(),
  showLogo: z.boolean().describe("Show the team logo on the public page."),
};

export type StatusPage = z.infer<typeof statusPage>;
export type StatusPageSubscriber = z.infer<typeof statusPageSubscriber>;
export type PublicStatusPage = z.infer<typeof publicStatusPage>;
export type StatusPageInput = {
  title: string;
  slug: string;
  resourceIds: string[];
  published?: boolean;
  showUptime?: boolean;
  description?: string;
  accentColor?: string | null;
  websiteUrl?: string | null;
  showLogo?: boolean;
};

export const statusPagesContract = {
  list: operation({
    method: "GET",
    path: "/status-pages",
    operationId: "list_status_pages",
    summary: "List status pages",
    description: "Lists a team's public status pages with their resources and subscriber count.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ ...teamQuery, ...cursorQuery }))
    .output(page(statusPage)),
  create: operation({
    method: "POST",
    path: "/status-pages",
    operationId: "create_status_page",
    summary: "Create a status page",
    description:
      "Creates a status page for resources. It stays private until published. Accent color, website and logo need a paid plan.",
    tag: TAG,
    area: AREA,
    successStatus: 201,
    scope: "mcp:execute",
    confirm: true,
  })
    .input(
      z.object({
        teamId,
        title: title.max(100),
        slug: pageSettings.slug,
        resourceIds: pageSettings.resourceIds,
        published: pageSettings.published.optional(),
        showUptime: pageSettings.showUptime.optional(),
        description: pageSettings.description.optional(),
        accentColor: pageSettings.accentColor.optional(),
        websiteUrl: pageSettings.websiteUrl.optional(),
        showLogo: pageSettings.showLogo.optional(),
      })
    )
    .output(statusPage),
  update: operation({
    method: "PATCH",
    path: "/status-pages/{statusPageId}",
    operationId: "update_status_page",
    summary: "Update a status page",
    description:
      "Renames, publishes, unpublishes or restyles a status page, or changes its resources.",
    tag: TAG,
    area: AREA,
    scope: "mcp:execute",
    confirm: true,
  })
    .input(
      z.object({
        statusPageId,
        title: title.max(100).optional(),
        slug: pageSettings.slug.optional(),
        resourceIds: pageSettings.resourceIds.optional(),
        published: pageSettings.published.optional(),
        showUptime: pageSettings.showUptime.optional(),
        description: pageSettings.description.optional(),
        accentColor: pageSettings.accentColor.optional(),
        websiteUrl: pageSettings.websiteUrl.optional(),
        showLogo: pageSettings.showLogo.optional(),
      })
    )
    .output(statusPage),
  remove: operation({
    method: "DELETE",
    path: "/status-pages/{statusPageId}",
    operationId: "delete_status_page",
    summary: "Delete a status page",
    description: "Deletes a status page and its subscribers; its public address stops working.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    confirm: true,
    destructive: true,
  })
    .input(z.object({ statusPageId }))
    .output(z.void()),
  subscribers: operation({
    method: "GET",
    path: "/status-pages/{statusPageId}/subscribers",
    operationId: "list_status_page_subscribers",
    summary: "List status page subscribers",
    description: "Lists the email subscribers of a status page, newest first.",
    tag: TAG,
    area: AREA,
  })
    .input(z.object({ statusPageId, ...cursorQuery }))
    .output(page(statusPageSubscriber)),
  removeSubscriber: operation({
    method: "DELETE",
    path: "/status-pages/{statusPageId}/subscribers/{subscriberId}",
    operationId: "remove_status_page_subscriber",
    summary: "Remove a subscriber",
    description: "Removes an email subscriber; they get no further updates.",
    tag: TAG,
    area: AREA,
    successStatus: 204,
    destructive: true,
  })
    .input(z.object({ statusPageId, subscriberId }))
    .output(z.void()),
  publicPage: operation({
    method: "GET",
    path: "/public-status-pages/{statusPageId}",
    operationId: "get_public_status_page",
    summary: "Get a public status page",
    description: "Returns a published status page as visitors see it.",
    tag: TAG,
    area: AREA,
    access: "public",
    mcp: "excluded",
    reason: PUBLIC_REASON,
  })
    .input(z.object({ statusPageId: id }))
    .output(publicStatusPage),
  subscribe: operation({
    method: "POST",
    path: "/public-status-pages/{statusPageId}/subscribers",
    operationId: "subscribe_to_status_page",
    summary: "Subscribe to a status page",
    description: "Sends a confirmation link to the email address.",
    tag: TAG,
    area: AREA,
    access: "public",
    mcp: "excluded",
    reason: PUBLIC_REASON,
    rateLimit: { limit: 5, windowMs: 60_000 },
  })
    .input(z.object({ statusPageId: id, email: z.email().min(3).max(320) }))
    .output(z.object({ accepted: z.literal(true) })),
  verify: operation({
    method: "POST",
    path: "/status-page-subscriptions/verify",
    operationId: "verify_status_page_subscription",
    summary: "Confirm a subscription",
    description: "Confirms an email subscription with the token from the confirmation link.",
    tag: TAG,
    area: AREA,
    access: "public",
    mcp: "excluded",
    reason: PUBLIC_REASON,
  })
    .input(z.object({ token: z.string().min(1).max(200) }))
    .output(z.object({ verified: z.literal(true) })),
  unsubscribe: operation({
    method: "POST",
    path: "/status-page-subscriptions/unsubscribe",
    operationId: "unsubscribe_from_status_page",
    summary: "End a subscription",
    description: "Ends an email subscription with the reference from an update email.",
    tag: TAG,
    area: AREA,
    access: "public",
    mcp: "excluded",
    reason: PUBLIC_REASON,
  })
    .input(z.object({ reference: z.string().min(1).max(500) }))
    .output(z.object({ unsubscribed: z.literal(true) })),
};
