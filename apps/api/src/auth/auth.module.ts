import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PlatformSettingsModule } from "../platform-settings/platform-settings.module.js";
import { KitModule } from "../pureportal/kit.module.js";
import { AccountRouter } from "./account.router.js";
import { AccountService } from "./account.service.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import { jwtSecret } from "./jwt-secret.js";
import { PasswordResetService } from "./password-reset.service.js";
import { SessionService } from "./session.service.js";
import { TwoFactorSettingsService } from "./two-factor-settings.service.js";
import { TwoFactorService } from "./two-factor.service.js";

@Module({
  imports: [
    KitModule,
    PlatformSettingsModule,
    JwtModule.register({
      secret: jwtSecret(),
      signOptions: { issuer: "mimorii", audience: "mimorii-web" },
      verifyOptions: { issuer: "mimorii", audience: "mimorii-web", algorithms: ["HS256"] },
    }),
  ],
  providers: [
    AccountRouter,
    AccountService,
    AuthService,
    AuthGuard,
    SessionService,
    PasswordResetService,
    TwoFactorService,
    TwoFactorSettingsService,
  ],
  exports: [AccountRouter, AuthService, AuthGuard, PasswordResetService, SessionService, JwtModule],
})
export class AuthModule {}
