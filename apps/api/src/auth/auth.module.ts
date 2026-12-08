import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { PlatformSettingsModule } from "../platform-settings/platform-settings.module.js";
import { AccountRouter } from "./account.router.js";
import { AccountService } from "./account.service.js";
import { ApiTokenScopeInterceptor } from "./api-token-scope.interceptor.js";
import { ApiTokensService } from "./api-tokens.service.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import { jwtSecret } from "./jwt-secret.js";
import { OptionalAuthGuard } from "./optional-auth.guard.js";
import { OAuthClientMetadataService } from "./oauth-client-metadata.service.js";
import { OAuthConnectionsService } from "./oauth-connections.service.js";
import { OAuthController } from "./oauth.controller.js";
import { OAuthService } from "./oauth.service.js";
import { PasswordResetService } from "./password-reset.service.js";
import { SessionService } from "./session.service.js";
import { TwoFactorSettingsService } from "./two-factor-settings.service.js";
import { TwoFactorService } from "./two-factor.service.js";

@Module({
  imports: [
    PlatformSettingsModule,
    JwtModule.register({
      secret: jwtSecret(),
      signOptions: { issuer: "mimorii", audience: "mimorii-web" },
      verifyOptions: { issuer: "mimorii", audience: "mimorii-web", algorithms: ["HS256"] },
    }),
  ],
  controllers: [AuthController, OAuthController],
  providers: [
    AccountRouter,
    AccountService,
    AuthService,
    AuthGuard,
    OptionalAuthGuard,
    ApiTokensService,
    OAuthClientMetadataService,
    OAuthService,
    OAuthConnectionsService,
    SessionService,
    PasswordResetService,
    TwoFactorService,
    TwoFactorSettingsService,
    { provide: APP_INTERCEPTOR, useClass: ApiTokenScopeInterceptor },
  ],
  exports: [
    AccountRouter,
    AuthService,
    AuthGuard,
    OptionalAuthGuard,
    OAuthService,
    PasswordResetService,
    SessionService,
    JwtModule,
  ],
})
export class AuthModule {}
