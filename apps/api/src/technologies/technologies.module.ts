import { Module } from "@nestjs/common";
import { TeamsModule } from "../teams/teams.module.js";
import { TechnologiesService } from "./technologies.service.js";

@Module({
  imports: [TeamsModule],
  providers: [TechnologiesService],
  exports: [TechnologiesService],
})
export class TechnologiesModule {}
