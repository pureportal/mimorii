import { Controller, Get } from "@nestjs/common";
import { DatabaseService } from "../database/database.service.js";
import { applicationVersion } from "../version.js";

@Controller("health")
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  async health() {
    const database = (await this.database.get<{ ok: number }>("SELECT 1 AS ok"))?.ok === 1;
    return {
      status: database ? "ok" : "unavailable",
      database,
      scheduler: process.env.MIMORII_SCHEDULER_ENABLED !== "false",
      time: new Date().toISOString(),
      version: applicationVersion,
    };
  }
}
