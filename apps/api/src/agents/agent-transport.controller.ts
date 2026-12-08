import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { AgentEnrollment } from "@mimorii/contracts";
import { BillingService } from "../billing/billing.service.js";
import { CurrentAgent, type AuthenticatedAgent } from "./agent-auth.js";
import { AgentGuard } from "./agent.guard.js";
import { AgentHeartbeatDto } from "./agents.dto.js";
import { AgentsService } from "./agents.service.js";
import { MobileDeviceStatusDto } from "./mobile-device-status.dto.js";
import { MobileDeviceStatusService } from "./mobile-device-status.service.js";

@ApiTags("Agent transport")
@ApiBearerAuth("agent-key")
@UseGuards(AgentGuard)
@Controller("agent")
export class AgentTransportController {
  constructor(
    private readonly agents: AgentsService,
    private readonly mobileDeviceStatuses: MobileDeviceStatusService,
    private readonly billing: BillingService
  ) {}

  @Get("enrollment")
  enrollment(@CurrentAgent() agent: AuthenticatedAgent): AgentEnrollment {
    return {
      agentId: agent.id,
      resourceId: agent.resourceId,
      resourceName: agent.resourceName,
      kind: agent.kind,
      collectionIntervalSeconds: agent.collectionIntervalSeconds,
    };
  }

  @Get("tasks")
  async poll(@CurrentAgent() agent: AuthenticatedAgent, @Query("limit") limit?: string) {
    const poll = await this.agents.poll(agent, limit ? Number(limit) : undefined);
    return { ...poll, plan: (await this.billing.snapshot()).plan };
  }

  @Post("heartbeat")
  @HttpCode(200)
  heartbeat(@CurrentAgent() agent: AuthenticatedAgent, @Body() input: AgentHeartbeatDto) {
    return this.agents.heartbeat(agent, input);
  }

  @Post("device-status")
  @HttpCode(200)
  async deviceStatus(
    @CurrentAgent() agent: AuthenticatedAgent,
    @Body() input: MobileDeviceStatusDto
  ) {
    const response = await this.mobileDeviceStatuses.report(agent, input);
    return { ...response, plan: (await this.billing.snapshot()).plan };
  }
}
