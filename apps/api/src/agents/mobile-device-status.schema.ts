import {
  mobileBatteryHealthValues,
  mobileBatteryPowerSources,
  mobileNetworkTransports,
  mobileThermalStatuses,
} from "@mimorii/contracts";
import * as z from "zod";

const amount = z.number().min(0);

export const mobileDeviceStatusSchema = z.strictObject({
  agentId: z.uuidv4(),
  submissionId: z.uuidv4(),
  schemaVersion: z.literal(1),
  observedAt: z.iso.datetime({ offset: true }),
  device: z.strictObject({
    manufacturer: z.string().min(1).max(100),
    model: z.string().min(1).max(100),
    androidRelease: z.string().min(1).max(40),
    apiLevel: z.int().min(24).max(100),
    securityPatch: z.string().min(1).max(40).nullish(),
  }),
  agent: z.strictObject({
    appVersion: z.string().min(1).max(40),
    buildNumber: z.int().min(1),
  }),
  uptimeSeconds: amount,
  battery: z.strictObject({
    percent: z.number().min(0).max(100).nullish(),
    charging: z.boolean().nullish(),
    powerSource: z.enum(mobileBatteryPowerSources),
    health: z.enum(mobileBatteryHealthValues).nullish(),
    temperatureCelsius: z.number().min(-100).max(200).nullish(),
  }),
  memory: z.strictObject({
    totalBytes: amount,
    availableBytes: amount,
    lowMemory: z.boolean(),
  }),
  storage: z.strictObject({
    totalBytes: amount,
    availableBytes: amount,
  }),
  connectivity: z.strictObject({
    connected: z.boolean(),
    internetValidated: z.boolean(),
    metered: z.boolean(),
    roaming: z.boolean().nullish(),
    vpn: z.boolean(),
    transport: z.enum(mobileNetworkTransports),
  }),
  power: z.strictObject({
    batterySaver: z.boolean(),
    deviceIdle: z.boolean(),
    backgroundRestricted: z.boolean().nullish(),
  }),
  thermalStatus: z.enum(mobileThermalStatuses).nullish(),
});

export type MobileDeviceStatusReport = z.infer<typeof mobileDeviceStatusSchema>;
