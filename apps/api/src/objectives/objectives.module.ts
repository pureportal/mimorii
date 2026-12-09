import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { TeamsModule } from "../teams/teams.module.js";
import { ObjectivesRouter } from "./objectives.router.js";
import { ObjectivesService } from "./objectives.service.js";

@Module({
  imports: [TeamsModule, NotificationsModule],
  providers: [ObjectivesService, ObjectivesRouter],
  exports: [ObjectivesService, ObjectivesRouter],
})
export class ObjectivesModule {}
