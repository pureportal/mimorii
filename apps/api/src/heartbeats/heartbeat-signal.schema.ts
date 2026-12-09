import * as z from "zod";

export const heartbeatSignalSchema = z.strictObject({
  message: z.string().max(500).optional(),
  durationMs: z.int().min(0).max(2_592_000_000).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const heartbeatReportingSchema = z.strictObject({ enabled: z.boolean() });

export type HeartbeatSignal = z.infer<typeof heartbeatSignalSchema>;
