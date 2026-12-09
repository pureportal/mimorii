import { Module } from "@nestjs/common";
import { KitModule } from "../pureportal/kit.module.js";
import { AccountRouter } from "./account.router.js";
import { AccountService } from "./account.service.js";

@Module({
  imports: [KitModule],
  providers: [AccountRouter, AccountService],
  exports: [AccountRouter],
})
export class AccountModule {}
