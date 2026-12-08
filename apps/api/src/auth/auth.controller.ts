import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../common/rows.js";
import { AuthGuard } from "./auth.guard.js";
import { ApiTokensService } from "./api-tokens.service.js";
import { CreateApiTokenDto } from "./auth.dto.js";
import { CurrentUser } from "./current-user.decorator.js";

@ApiTags("Authentication")
@Controller("auth")
export class AuthController {
  constructor(private readonly apiTokens: ApiTokensService) {}

  @Get("api-tokens")
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  apiTokenList(@CurrentUser() user: AuthenticatedUser) {
    return this.apiTokens.list(user.id);
  }

  @Post("api-tokens")
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  createApiToken(@CurrentUser() user: AuthenticatedUser, @Body() input: CreateApiTokenDto) {
    return this.apiTokens.create(user.id, input);
  }

  @Delete("api-tokens/:id")
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  revokeApiToken(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.apiTokens.revoke(user.id, id);
  }
}
