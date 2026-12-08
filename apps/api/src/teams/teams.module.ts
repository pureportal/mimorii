import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { TeamAccessService } from "./team-access.service.js";
import { TeamLogosService } from "./team-logos.service.js";
import { TeamsRouter } from "./teams.router.js";
import { TeamsService } from "./teams.service.js";

@Module({
  imports: [AuthModule],
  providers: [TeamsService, TeamAccessService, TeamLogosService, TeamsRouter],
  exports: [TeamsService, TeamAccessService, TeamLogosService, TeamsRouter],
})
export class TeamsModule {}
