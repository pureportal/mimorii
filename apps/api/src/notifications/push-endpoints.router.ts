import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { actorOf, guard, type ApiContext } from "@pureportal/api";
import { pushEndpointsContract } from "../contract/push-endpoints.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { PushEndpointsService } from "./push-endpoints.service.js";

@Injectable()
export class PushEndpointsRouter {
  constructor(private readonly pushEndpoints: PushEndpointsService) {}

  create() {
    const api = implement(pushEndpointsContract).$context<ApiContext>().use(guard).use(httpErrors);
    return implement(pushEndpointsContract)
      .$context<ApiContext>()
      .router({
        capabilities: api.capabilities.handler(({ context }) =>
          this.pushEndpoints.capabilities(actorOf(context).userId)
        ),
        register: api.register.handler(({ input, context }) =>
          this.pushEndpoints.register(actorOf(context).userId, input)
        ),
        remove: api.remove.handler(({ input, context }) =>
          this.pushEndpoints.remove(actorOf(context).userId, input.pushEndpointId)
        ),
      });
  }
}
