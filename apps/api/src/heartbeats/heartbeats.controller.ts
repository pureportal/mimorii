import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ZodBodyPipe } from "../common/zod-body.pipe.js";
import {
  heartbeatReportingSchema,
  heartbeatSignalSchema,
  type HeartbeatSignal,
} from "./heartbeat-signal.schema.js";
import { HeartbeatsService } from "./heartbeats.service.js";

const heartbeatRateLimit = Math.min(
  Math.max(Number(process.env.MIMORII_HEARTBEAT_RATE_LIMIT) || 2_000, 10),
  100_000
);

const signalBody = new ZodBodyPipe(heartbeatSignalSchema);

@Controller("heartbeats")
export class HeartbeatIngestionController {
  constructor(private readonly heartbeats: HeartbeatsService) {}

  @Post(":token/reporting")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  reporting(
    @Param("token") token: string,
    @Body(new ZodBodyPipe(heartbeatReportingSchema)) input: { enabled: boolean }
  ) {
    return this.heartbeats.setReporting(token, input.enabled);
  }

  @Post(":token")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  succeeded(@Param("token") token: string, @Body(signalBody) input: HeartbeatSignal) {
    return this.heartbeats.signal(token, "succeeded", input);
  }

  @Post(":token/start")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  started(@Param("token") token: string, @Body(signalBody) input: HeartbeatSignal) {
    return this.heartbeats.signal(token, "started", input);
  }

  @Post(":token/fail")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  failed(@Param("token") token: string, @Body(signalBody) input: HeartbeatSignal) {
    return this.heartbeats.signal(token, "failed", input);
  }
}
