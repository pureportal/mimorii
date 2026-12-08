import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { appKinds, fromSnakeCase } from "@mimorii/contracts";
import { actorOf, guard, setLocation, type ApiContext } from "@pureportal/api";
import { appsContract } from "../contract/apps.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { AppIntegrationsService } from "./app-integrations.service.js";

@Injectable()
export class AppsRouter {
  constructor(private readonly apps: AppIntegrationsService) {}

  create() {
    const api = implement(appsContract).$context<ApiContext>().use(guard).use(httpErrors);
    return implement(appsContract)
      .$context<ApiContext>()
      .router({
        create: api.create.handler(async ({ input, context }) => {
          const created = await this.apps.create(actorOf(context).userId, input.teamId, {
            kind: fromSnakeCase(appKinds, input.kind),
            name: input.title,
            ...(input.address === undefined ? {} : { address: input.address }),
          });
          setLocation(context, `/api/v1/resources/${created.resource.id}`);
          return created;
        }),
      });
  }
}
