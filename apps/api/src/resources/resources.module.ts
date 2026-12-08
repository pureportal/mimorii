import { Module } from "@nestjs/common";
import { TeamsModule } from "../teams/teams.module.js";
import { LogsModule } from "../logs/logs.module.js";
import { MaintenanceModule } from "../maintenance/maintenance.module.js";
import { TechnologiesModule } from "../technologies/technologies.module.js";
import { ResourcesRouter } from "./resources.router.js";
import { ResourcesService } from "./resources.service.js";
import { FaviconFetcherService } from "./favicon-fetcher.service.js";
import { ResourceImagesService } from "./resource-images.service.js";
import { WebsiteDiscoveryService } from "./website-discovery.service.js";

@Module({
  imports: [TeamsModule, MaintenanceModule, LogsModule, TechnologiesModule],
  providers: [
    FaviconFetcherService,
    ResourceImagesService,
    ResourcesRouter,
    ResourcesService,
    WebsiteDiscoveryService,
  ],
  exports: [ResourceImagesService, ResourcesRouter, ResourcesService],
})
export class ResourcesModule {}
