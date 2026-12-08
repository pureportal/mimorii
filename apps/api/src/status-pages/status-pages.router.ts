import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import {
  actorOf,
  decodeCursor,
  guard,
  pageOf,
  setLocation,
  type ApiContext,
} from "@pureportal/api";
import * as z from "zod";
import { titlePage } from "../common/title-page.js";
import { statusPagesContract } from "../contract/status-pages.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { StatusPagesService } from "./status-pages.service.js";

const subscriberCursor = z.object({ createdAt: z.string(), id: z.string() });

@Injectable()
export class StatusPagesRouter {
  constructor(
    private readonly statusPages: StatusPagesService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(statusPagesContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (context: ApiContext, id: string) =>
      this.access.teamOf("status_page", id, actorOf(context).userId);
    return implement(statusPagesContract)
      .$context<ApiContext>()
      .router({
        list: api.list.handler(async ({ input, context }) =>
          titlePage(
            await this.statusPages.list(actorOf(context).userId, input.teamId),
            input.limit,
            input.cursor
          )
        ),
        create: api.create.handler(async ({ input, context }) => {
          const { teamId, ...settings } = input;
          const created = await this.statusPages.create(actorOf(context).userId, teamId, settings);
          setLocation(context, `/api/v1/status-pages/${created.id}`);
          return created;
        }),
        update: api.update.handler(async ({ input, context }) => {
          const { statusPageId, ...settings } = input;
          return this.statusPages.update(
            actorOf(context).userId,
            await owner(context, statusPageId),
            statusPageId,
            settings
          );
        }),
        remove: api.remove.handler(async ({ input, context }) =>
          this.statusPages.remove(
            actorOf(context).userId,
            await owner(context, input.statusPageId),
            input.statusPageId
          )
        ),
        subscribers: api.subscribers.handler(async ({ input, context }) => {
          const subscribers = await this.statusPages.subscribers(
            actorOf(context).userId,
            await owner(context, input.statusPageId),
            input.statusPageId
          );
          const after = decodeCursor(input.cursor, subscriberCursor);
          const remaining = after
            ? subscribers.filter(
                (subscriber) =>
                  subscriber.createdAt < after.createdAt ||
                  (subscriber.createdAt === after.createdAt && subscriber.id < after.id)
              )
            : subscribers;
          return pageOf(remaining.slice(0, input.limit + 1), input.limit, (last) => ({
            createdAt: last.createdAt,
            id: last.id,
          }));
        }),
        removeSubscriber: api.removeSubscriber.handler(async ({ input, context }) =>
          this.statusPages.removeSubscriber(
            actorOf(context).userId,
            await owner(context, input.statusPageId),
            input.statusPageId,
            input.subscriberId
          )
        ),
        publicPage: api.publicPage.handler(({ input }) =>
          this.statusPages.publicPage(input.statusPageId)
        ),
        subscribe: api.subscribe.handler(({ input }) =>
          this.statusPages.subscribe(input.statusPageId, { email: input.email })
        ),
        verify: api.verify.handler(({ input }) => this.statusPages.verify(input.token)),
        unsubscribe: api.unsubscribe.handler(({ input }) =>
          this.statusPages.unsubscribe(input.reference)
        ),
      });
  }
}
