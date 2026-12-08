import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { HeartbeatSignalDto, HeartbeatReportingDto } from "./heartbeats.dto.js";
import { HeartbeatsService } from "./heartbeats.service.js";

const heartbeatRateLimit = Math.min(
  Math.max(Number(process.env.MIMORII_HEARTBEAT_RATE_LIMIT) || 2_000, 10),
  100_000
);

@ApiTags("Heartbeat ingestion")
@Controller("heartbeats")
export class HeartbeatIngestionController {
  constructor(private readonly heartbeats: HeartbeatsService) {}

  @Post(":token/reporting")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  reporting(@Param("token") token: string, @Body() input: HeartbeatReportingDto) {
    return this.heartbeats.setReporting(token, input.enabled);
  }

  @Post(":token")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  succeeded(@Param("token") token: string, @Body() input: HeartbeatSignalDto) {
    return this.heartbeats.signal(token, "succeeded", input);
  }

  @Post(":token/start")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  started(@Param("token") token: string, @Body() input: HeartbeatSignalDto) {
    return this.heartbeats.signal(token, "started", input);
  }

  @Post(":token/fail")
  @HttpCode(202)
  @Throttle({ default: { limit: heartbeatRateLimit, ttl: 60_000 } })
  failed(@Param("token") token: string, @Body() input: HeartbeatSignalDto) {
    return this.heartbeats.signal(token, "failed", input);
  }
}
