import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TrafficCollectorService } from "./traffic-collector.service.js";
import { TrafficCountsService } from "./traffic-counts.service.js";
import { verifiedHeatmapSite } from "./traffic-heatmap-token.js";
import { TrafficReportsService } from "./traffic-reports.service.js";

const trackerScript = readFileSync(
  fileURLToPath(import.meta.resolve("@mimorii/tracker/script.js")),
  "utf8"
);
const collectRateLimit = Math.min(
  Math.max(Number(process.env.MIMORII_TRAFFIC_RATE_LIMIT) || 600, 10),
  100_000
);
const countRateLimit = collectRateLimit * 20;

@Controller("traffic")
export class TrafficPublicController {
  constructor(
    private readonly collector: TrafficCollectorService,
    private readonly counts: TrafficCountsService,
    private readonly reports: TrafficReportsService
  ) {}

  @Get("script.js")
  @Header("Content-Type", "application/javascript; charset=utf-8")
  @Header("Cache-Control", "public, max-age=3600")
  script(): string {
    return trackerScript;
  }

  @Post("collect")
  @HttpCode(202)
  @Throttle({ default: { limit: collectRateLimit, ttl: 60_000 } })
  async collect(@Req() request: Request): Promise<{ heatmaps: boolean }> {
    const result = await this.collector.collect(request.body, {
      ip: request.ip ?? "",
      userAgent: request.get("user-agent") ?? "",
    });
    return { heatmaps: result.accepted && result.heatmaps };
  }

  @Post("forget")
  @HttpCode(204)
  @Throttle({ default: { limit: collectRateLimit, ttl: 60_000 } })
  forget(@Req() request: Request): Promise<void> {
    return this.collector.forget(request.body);
  }

  @Post("count/:siteKey")
  @HttpCode(204)
  @Throttle({ default: { limit: countRateLimit, ttl: 60_000 } })
  count(@Req() request: Request, @Param("siteKey") siteKey: string): Promise<void> {
    return this.counts.count(siteKey, request.headers);
  }

  @Get("heatmap")
  @Header("Cache-Control", "no-store")
  overlay(
    @Query("token") token?: string,
    @Query("path") path?: string,
    @Query("device") device?: string
  ) {
    const siteId = verifiedHeatmapSite(token);
    if (!siteId) throw new UnauthorizedException("Heatmap link expired");
    return this.reports.overlay(siteId, { path, device });
  }
}
