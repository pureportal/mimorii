import { Module } from "@nestjs/common";
import { KitService } from "./kit.service.js";

@Module({
  providers: [KitService],
  exports: [KitService],
})
export class KitModule {}
