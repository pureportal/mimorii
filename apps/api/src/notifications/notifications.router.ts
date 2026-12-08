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
import { fromSnakeConditionGroup } from "@mimorii/contracts";
import { notificationsContract } from "../contract/notifications.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { TeamAccessService } from "../teams/team-access.service.js";
import { fromApiEvents, toApiChannel, toApiDelivery, toApiPolicy } from "./notification-api.js";
import { NotificationPoliciesService } from "./notification-policies.service.js";
import { NotificationsService } from "./notifications.service.js";

const titleCursor = z.object({ title: z.string(), id: z.string() });
const deliveryCursor = z.object({ createdAt: z.string(), id: z.string() });

function titlePage<TItem extends { id: string; title: string }>(
  items: TItem[],
  limit: number,
  cursor: string | undefined
) {
  const after = decodeCursor(cursor, titleCursor);
  const key = (item: { id: string; title: string }) =>
    `${item.title.toLowerCase()}\u0000${item.id}`;
  const sorted = items
    .filter((item) => !after || key(item) > key(after))
    .toSorted((left, right) => key(left).localeCompare(key(right)));
  return pageOf(sorted.slice(0, limit + 1), limit, (last) => ({ title: last.title, id: last.id }));
}

@Injectable()
export class NotificationsRouter {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly policies: NotificationPoliciesService,
    private readonly access: TeamAccessService
  ) {}

  create() {
    const api = implement(notificationsContract).$context<ApiContext>().use(guard).use(httpErrors);
    const owner = (
      context: ApiContext,
      entity: "notification_channel" | "notification_policy" | "notification_delivery",
      id: string
    ) => this.access.teamOf(entity, id, actorOf(context).userId);
    return implement(notificationsContract)
      .$context<ApiContext>()
      .router({
        channels: api.channels.handler(async ({ input, context }) => {
          const channels = await this.notifications.list(actorOf(context).userId, input.teamId);
          return titlePage(channels.map(toApiChannel), input.limit, input.cursor);
        }),
        createChannel: api.createChannel.handler(async ({ input, context }) => {
          const { teamId, title, ...settings } = input;
          const created = toApiChannel(
            await this.notifications.create(actorOf(context).userId, teamId, {
              ...settings,
              name: title,
            })
          );
          setLocation(context, `/api/v1/notification-channels/${created.id}`);
          return created;
        }),
        updateChannel: api.updateChannel.handler(async ({ input, context }) => {
          const { notificationChannelId, title, ...settings } = input;
          return toApiChannel(
            await this.notifications.update(
              actorOf(context).userId,
              await owner(context, "notification_channel", notificationChannelId),
              notificationChannelId,
              { ...settings, ...(title === undefined ? {} : { name: title }) }
            )
          );
        }),
        removeChannel: api.removeChannel.handler(async ({ input, context }) =>
          this.notifications.remove(
            actorOf(context).userId,
            await owner(context, "notification_channel", input.notificationChannelId),
            input.notificationChannelId
          )
        ),
        testChannel: api.testChannel.handler(async ({ input, context }) =>
          toApiDelivery(
            await this.notifications.test(
              actorOf(context).userId,
              await owner(context, "notification_channel", input.notificationChannelId),
              input.notificationChannelId
            )
          )
        ),
        policies: api.policies.handler(async ({ input, context }) => {
          const policies = await this.policies.list(actorOf(context).userId, input.teamId);
          return titlePage(policies.map(toApiPolicy), input.limit, input.cursor);
        }),
        createPolicy: api.createPolicy.handler(async ({ input, context }) => {
          const { teamId, title, events, condition, ...settings } = input;
          const created = toApiPolicy(
            await this.policies.create(actorOf(context).userId, teamId, {
              ...settings,
              name: title,
              events: fromApiEvents(events),
              condition: fromSnakeConditionGroup(condition),
            })
          );
          setLocation(context, `/api/v1/notification-policies/${created.id}`);
          return created;
        }),
        updatePolicy: api.updatePolicy.handler(async ({ input, context }) => {
          const { notificationPolicyId, title, events, condition, ...settings } = input;
          return toApiPolicy(
            await this.policies.update(
              actorOf(context).userId,
              await owner(context, "notification_policy", notificationPolicyId),
              notificationPolicyId,
              {
                ...settings,
                ...(title === undefined ? {} : { name: title }),
                ...(events === undefined ? {} : { events: fromApiEvents(events) }),
                ...(condition === undefined
                  ? {}
                  : { condition: fromSnakeConditionGroup(condition) }),
              }
            )
          );
        }),
        removePolicy: api.removePolicy.handler(async ({ input, context }) =>
          this.policies.remove(
            actorOf(context).userId,
            await owner(context, "notification_policy", input.notificationPolicyId),
            input.notificationPolicyId
          )
        ),
        deliveries: api.deliveries.handler(async ({ input, context }) => {
          const deliveries = await this.notifications.deliveries(
            actorOf(context).userId,
            input.teamId,
            { limit: input.limit + 1, after: decodeCursor(input.cursor, deliveryCursor) }
          );
          return pageOf(deliveries.map(toApiDelivery), input.limit, (last) => ({
            createdAt: last.createdAt,
            id: last.id,
          }));
        }),
        retryDelivery: api.retryDelivery.handler(async ({ input, context }) =>
          toApiDelivery(
            await this.notifications.retry(
              actorOf(context).userId,
              await owner(context, "notification_delivery", input.notificationDeliveryId),
              input.notificationDeliveryId
            )
          )
        ),
      });
  }
}
