import { notificationEndpointPlatforms } from "@mimorii/contracts";
import { id, operation, timestamp } from "@pureportal/api";
import * as z from "zod";

const TAG = "Notifications";
const AREA = "notifications";
const REASON = "Devices register themselves from the signed-in app";

const pushEndpointId = id.describe("Push endpoint ID returned by register_push_endpoint.");
const deviceKey = z.uuid().describe("Random key the device keeps for its registration.");

function pushKey(expectedBytes: number) {
  return z
    .string()
    .max(512)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/)
    .refine((value) => Buffer.from(value, "base64url").length === expectedBytes, {
      message: `Must encode ${expectedBytes} bytes`,
    });
}

const pushEndpoint = z.object({
  id,
  platform: z.enum(notificationEndpointPlatforms),
  status: z.enum(["active", "invalid"]),
  lastSeenAt: timestamp,
  lastError: z.string().nullable(),
  createdAt: timestamp,
});

const pushCapabilities = z.object({
  endpoints: z.array(pushEndpoint),
  web: z.object({ available: z.boolean(), vapidPublicKey: z.string().nullable() }),
  android: z.object({ available: z.boolean() }),
});

const webRegistration = z.object({
  platform: z.literal("web"),
  deviceKey,
  subscription: z.object({
    endpoint: z
      .url({ protocol: /^https$/ })
      .max(2048)
      .refine((value) => {
        const url = new URL(value);
        return !url.username && !url.password;
      }, "Must not contain credentials"),
    keys: z.object({ p256dh: pushKey(65), auth: pushKey(16) }),
  }),
});

const androidRegistration = z.object({
  platform: z.literal("android"),
  deviceKey,
  installationId: z
    .string()
    .min(10)
    .max(300)
    .regex(/^[A-Za-z0-9_-]+$/)
    .describe("Firebase installation ID."),
});

export type PushEndpoint = z.infer<typeof pushEndpoint>;
export type PushCapabilities = z.infer<typeof pushCapabilities>;
export type PushRegistration =
  | z.infer<typeof webRegistration>
  | z.infer<typeof androidRegistration>;

export const pushEndpointsContract = {
  capabilities: operation({
    method: "GET",
    path: "/push-endpoints/capabilities",
    operationId: "get_push_capabilities",
    summary: "Get push capabilities",
    description: "Returns your registered devices and which push platforms the server supports.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
  })
    .input(z.object({}))
    .output(pushCapabilities),
  register: operation({
    method: "POST",
    path: "/push-endpoints",
    operationId: "register_push_endpoint",
    summary: "Register a push endpoint",
    description: "Registers this device for push notifications or refreshes its registration.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
  })
    .input(z.discriminatedUnion("platform", [webRegistration, androidRegistration]))
    .output(pushEndpoint),
  remove: operation({
    method: "DELETE",
    path: "/push-endpoints/{pushEndpointId}",
    operationId: "delete_push_endpoint",
    summary: "Delete a push endpoint",
    description: "Stops push notifications to a device.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: REASON,
    successStatus: 204,
  })
    .input(z.object({ pushEndpointId }))
    .output(z.void()),
};
