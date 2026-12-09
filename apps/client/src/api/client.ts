import createFetchClient, { type Middleware } from "openapi-fetch";
import createQueryClient from "openapi-react-query";
import { apiError, getServerUrl, sessionFetch } from "../lib/api";
import type { operations, paths } from "./generated/schema";
import type { SnakeNotificationConditionGroup } from "@mimorii/contracts";

type IncidentPage = operations["search_incidents"]["responses"][200]["content"]["application/json"];

export type Incident = operations["get_incident"]["responses"][200]["content"]["application/json"];
export type IncidentListItem = IncidentPage["items"][number];
export type MaintenanceWindow =
  operations["get_maintenance_window"]["responses"][200]["content"]["application/json"];
export type Objective =
  operations["update_objective"]["responses"][200]["content"]["application/json"];
export type Check = operations["get_check"]["responses"][200]["content"]["application/json"];
export type CheckConfig =
  operations["create_check"]["requestBody"]["content"]["application/json"]["config"];
export type CheckResultPage =
  operations["get_check_history"]["responses"][200]["content"]["application/json"];
export type Heartbeat =
  operations["get_heartbeat"]["responses"][200]["content"]["application/json"];
export type HeartbeatEvent =
  operations["get_heartbeat_history"]["responses"][200]["content"]["application/json"]["items"][number];
export type HeartbeatWithToken =
  operations["create_heartbeat"]["responses"][201]["content"]["application/json"];
export type Agent = operations["get_agent"]["responses"][200]["content"]["application/json"];
export type MobileDeviceStatus = NonNullable<Agent["deviceStatus"]>;
export type Resource = operations["get_resource"]["responses"][200]["content"]["application/json"];
export type ResourceAlert =
  operations["create_resource_alert"]["responses"][201]["content"]["application/json"];
export type TeamMember =
  operations["update_team_member"]["responses"][200]["content"]["application/json"];
export type TeamInvitation =
  operations["list_team_invitations"]["responses"][200]["content"]["application/json"]["items"][number];
export type CreatedTeamInvitation =
  operations["create_team_invitation"]["responses"][201]["content"]["application/json"];
export type TeamOverview =
  operations["get_team_overview"]["responses"][200]["content"]["application/json"];
export type AvailabilityReport =
  operations["get_availability_report"]["responses"][200]["content"]["application/json"];
export type AuditEvent =
  operations["list_audit_events"]["responses"][200]["content"]["application/json"]["items"][number];
export type ExportDatasetId = operations["download_export"]["parameters"]["path"]["dataset"];
export type BillingPlan =
  operations["get_billing_plan"]["responses"][200]["content"]["application/json"];
export type BillingOffer = BillingPlan["offers"][number];
export type BillingCheckout =
  operations["create_checkout"]["responses"][201]["content"]["application/json"];
export type BillingPurchaseIds =
  operations["create_google_play_purchase_ids"]["responses"][200]["content"]["application/json"];
export type LogSettings =
  operations["get_log_settings"]["responses"][200]["content"]["application/json"];
export type LogIngestionEndpoints = LogSettings["endpoints"];
export type LogSource =
  operations["update_log_source"]["responses"][200]["content"]["application/json"];
export type LogSourceWithToken =
  operations["create_log_source"]["responses"][201]["content"]["application/json"];
export type SavedLogSearch =
  operations["create_saved_log_search"]["responses"][201]["content"]["application/json"];
export type LogAlert =
  operations["update_log_alert"]["responses"][200]["content"]["application/json"];
export type LogAlertComparison = LogAlert["comparison"];
export type LogAlertPreview =
  operations["preview_log_alert"]["responses"][200]["content"]["application/json"];
export type LogEntryPage =
  operations["search_logs"]["responses"][200]["content"]["application/json"];
export type NotificationChannel =
  operations["update_notification_channel"]["responses"][200]["content"]["application/json"];
export type NotificationPolicy = Omit<
  operations["update_notification_policy"]["responses"][200]["content"]["application/json"],
  "condition"
> & { condition: SnakeNotificationConditionGroup };
export type NotificationDelivery =
  operations["retry_notification_delivery"]["responses"][200]["content"]["application/json"];
export type PushCapabilities =
  operations["get_push_capabilities"]["responses"][200]["content"]["application/json"];
export type PushEndpoint =
  operations["register_push_endpoint"]["responses"][200]["content"]["application/json"];
export type StatusPage =
  operations["update_status_page"]["responses"][200]["content"]["application/json"];
export type StatusPageSubscriber =
  operations["list_status_page_subscribers"]["responses"][200]["content"]["application/json"]["items"][number];
export type PublicStatusPage =
  operations["get_public_status_page"]["responses"][200]["content"]["application/json"];
export type DashboardSummary =
  operations["list_dashboards"]["responses"][200]["content"]["application/json"]["items"][number];
export type Dashboard =
  operations["get_dashboard"]["responses"][200]["content"]["application/json"];
export type DashboardWithKey =
  operations["update_dashboard"]["responses"][200]["content"]["application/json"];
export type PublicDashboard =
  operations["get_public_dashboard"]["responses"][200]["content"]["application/json"];
export type TrafficSite =
  operations["get_traffic_site"]["responses"][200]["content"]["application/json"];
export type TrafficReport =
  operations["get_traffic_report"]["responses"][200]["content"]["application/json"];
export type TrafficTotals = TrafficReport["totals"];
export type TrafficLive =
  operations["get_live_traffic"]["responses"][200]["content"]["application/json"];
export type TrafficHeatmap =
  operations["get_traffic_heatmap"]["responses"][200]["content"]["application/json"];
export type TrafficHeatmapLink =
  operations["create_heatmap_link"]["responses"][200]["content"]["application/json"];
export type CreatedApp = operations["create_app"]["responses"][201]["content"]["application/json"];
export type Team =
  operations["list_teams"]["responses"][200]["content"]["application/json"]["items"][number];
export type User = operations["get_me"]["responses"][200]["content"]["application/json"]["user"];
export type AuthSession =
  operations["refresh_session"]["responses"][200]["content"]["application/json"];
export type SignInChallenge =
  operations["sign_in"]["responses"][200]["content"]["application/json"];
export type TwoFactorEnrollment =
  operations["enroll_two_factor"]["responses"][200]["content"]["application/json"];
export type TwoFactorStatus =
  operations["get_two_factor"]["responses"][200]["content"]["application/json"];
export type RecoveryCodes =
  operations["regenerate_recovery_codes"]["responses"][200]["content"]["application/json"];
export type TwoFactorReplacement =
  operations["start_two_factor_replacement"]["responses"][200]["content"]["application/json"];
export type PasswordResetInspection =
  operations["inspect_password_reset"]["responses"][200]["content"]["application/json"];
export type PlatformStatistics =
  operations["get_platform_statistics"]["responses"][200]["content"]["application/json"];
export type PlatformUsersPage =
  operations["list_platform_users"]["responses"][200]["content"]["application/json"];
export type PlatformUser = PlatformUsersPage["items"][number];
export type PlatformTeamsPage =
  operations["list_platform_teams"]["responses"][200]["content"]["application/json"];
export type PlatformTeam = PlatformTeamsPage["items"][number];
export type PlatformSettings =
  operations["get_platform_settings"]["responses"][200]["content"]["application/json"];
export type PlatformAuditEventsPage =
  operations["list_platform_audit_events"]["responses"][200]["content"]["application/json"];
export type IssuedPasswordReset =
  operations["issue_password_reset"]["responses"][200]["content"]["application/json"];
export type WebsiteDiscovery =
  operations["discover_resources"]["responses"][200]["content"]["application/json"];
export type ConnectedAppsPage =
  operations["list_connected_apps"]["responses"][200]["content"]["application/json"];
export type ConnectedApp = ConnectedAppsPage["items"][number];
export type ConnectionTrust = NonNullable<ConnectedApp["trust"]>;
export type ConnectionScope = ConnectedApp["scopes"][number];
export type ConnectedAppToolCallsPage =
  operations["list_connected_app_tool_calls"]["responses"][200]["content"]["application/json"];
export type CreatedAccessToken =
  operations["create_access_token"]["responses"][201]["content"]["application/json"];
export type WebhookSubscriptionsPage =
  operations["list_webhook_subscriptions"]["responses"][200]["content"]["application/json"];
export type WebhookSubscription = WebhookSubscriptionsPage["items"][number];
export type WebhookEventType = WebhookSubscription["eventTypes"][number];
export type CreatedWebhookSubscription =
  operations["create_webhook_subscription"]["responses"][201]["content"]["application/json"];
export type WebhookDeliveriesPage =
  operations["list_webhook_deliveries"]["responses"][200]["content"]["application/json"];
export type WebhookDelivery = WebhookDeliveriesPage["items"][number];
export type AuthorizationRequest =
  operations["get_authorization_request"]["responses"][200]["content"]["application/json"];
export type AuthorizationDecision =
  operations["decide_authorization_request"]["responses"][200]["content"]["application/json"];

interface Page<TItem> {
  items: TItem[];
  nextCursor: string | null;
}

export async function collectPages<TItem>(
  fetchPage: (cursor: string) => Promise<Page<TItem> | undefined>,
  maxItems = Number.POSITIVE_INFINITY
): Promise<TItem[]> {
  const items: TItem[] = [];
  let cursor: string | null = "";
  while (cursor !== null && items.length < maxItems) {
    const page: Page<TItem> | undefined = await fetchPage(cursor);
    if (!page) break;
    items.push(...page.items);
    cursor = page.nextCursor;
  }
  return items.slice(0, maxItems);
}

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
