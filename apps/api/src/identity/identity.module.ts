import { Module } from "@nestjs/common";
import { KitModule } from "../pureportal/kit.module.js";
import { IdentityService } from "./identity.service.js";
import { SignInProviderService } from "./sign-in-provider.service.js";

@Module({
  imports: [KitModule],
  providers: [IdentityService, SignInProviderService],
  exports: [IdentityService, SignInProviderService],
})
export class IdentityModule {}
