import { Module } from "@nestjs/common";
import { KitModule } from "../pureportal/kit.module.js";
import { RetentionService } from "./retention.service.js";

@Module({ imports: [KitModule], providers: [RetentionService] })
export class RetentionModule {}
