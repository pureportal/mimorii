import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import type { AuthenticatedRequest } from "./current-user.decorator.js";
import { readBearerToken } from "./bearer-token.js";
import { SessionService } from "./session.service.js";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = readBearerToken(request);
    if (!token) throw new UnauthorizedException("Sign in required");
    const session = await this.sessions.authenticate(token);
    if (!session) throw new UnauthorizedException("Session expired");
    (request as AuthenticatedRequest).user = session.user;
    return true;
  }
}
