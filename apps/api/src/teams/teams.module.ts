import { Module } from "@nestjs/common";
import { TeamAccessService } from "./team-access.service.js";
import { TeamLogosService } from "./team-logos.service.js";
import { TeamsRouter } from "./teams.router.js";
import { TeamsService } from "./teams.service.js";

@Module({
  providers: [TeamsService, TeamAccessService, TeamLogosService, TeamsRouter],
  exports: [TeamsService, TeamAccessService, TeamLogosService, TeamsRouter],
})
export class TeamsModule {}
