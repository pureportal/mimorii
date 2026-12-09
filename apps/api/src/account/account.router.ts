import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { actorOf, guard, streamDownload, type ApiContext } from "@pureportal/api";
import { accountContract } from "../contract/account.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { AccountService } from "./account.service.js";

@Injectable()
export class AccountRouter {
  constructor(private readonly account: AccountService) {}

  create() {
    const api = implement(accountContract).$context<ApiContext>().use(guard).use(httpErrors);
    return implement(accountContract)
      .$context<ApiContext>()
      .router({
        me: api.me.handler(({ context }) => this.account.current(actorOf(context).userId)),
        updateProfile: api.updateProfile.handler(({ input, context }) =>
          this.account.updateProfile(actorOf(context).userId, input)
        ),
        exportPersonalData: api.exportPersonalData.handler(async ({ context }) => {
          context.resHeaders?.set("cache-control", "no-store");
          const data = await this.account.export(actorOf(context).userId);
          return streamDownload(
            (async function* () {
              yield JSON.stringify(data, null, 2);
            })(),
            { name: "mimorii-personal-data.json", type: "application/json" }
          );
        }),
        acknowledgeTour: api.acknowledgeTour.handler(({ input, context }) =>
          this.account.acknowledgeTour(actorOf(context).userId, input.tourId)
        ),
      });
  }
}
