import {
  notificationConditionOperators,
  type NotificationConditionGroup,
  type NotificationConditionNode,
  type NotificationConditionOperator,
  type NotificationConditionValue,
} from "./index.js";
import { fromSnakeCase, snakeCase, type SnakeCase } from "./snake-case.js";

export interface SnakeNotificationCondition {
  kind: "condition";
  field: string;
  operator: SnakeCase<NotificationConditionOperator>;
  value?: NotificationConditionValue;
}

export interface SnakeNotificationConditionGroup {
  kind: "group";
  operator: "and" | "or";
  conditions: Array<SnakeNotificationCondition | SnakeNotificationConditionGroup>;
}

type SnakeNotificationConditionNode = SnakeNotificationConditionGroup["conditions"][number];

export function toSnakeConditionGroup(
  group: NotificationConditionGroup
): SnakeNotificationConditionGroup {
  return { kind: "group", operator: group.operator, conditions: group.conditions.map(toSnakeNode) };
}

function toSnakeNode(node: NotificationConditionNode): SnakeNotificationConditionNode {
  if (node.kind === "group") return toSnakeConditionGroup(node);
  return {
    kind: "condition",
    field: node.field,
    operator: snakeCase(node.operator),
    ...(node.value === undefined ? {} : { value: node.value }),
  };
}

export function fromSnakeConditionGroup(
  group: SnakeNotificationConditionGroup
): NotificationConditionGroup {
  return {
    kind: "group",
    operator: group.operator,
    conditions: group.conditions.map(fromSnakeNode),
  };
}

function fromSnakeNode(node: SnakeNotificationConditionNode): NotificationConditionNode {
  if (node.kind === "group") return fromSnakeConditionGroup(node);
  return {
    kind: "condition",
    field: node.field,
    operator: fromSnakeCase(notificationConditionOperators, node.operator),
    ...(node.value === undefined ? {} : { value: node.value }),
  };
}
