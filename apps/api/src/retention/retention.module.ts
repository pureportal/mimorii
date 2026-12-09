import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { KitModule } from "../pureportal/kit.module.js";
import { RetentionService } from "./retention.service.js";

@Module({ imports: [KitModule, IdentityModule], providers: [RetentionService] })
export class RetentionModule {}
