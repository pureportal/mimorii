import { appDefinitions, appKinds, fromSnakeCase } from "@mimorii/contracts";
import type { Resource } from "../api/client";

export const resourceKindLabels: Record<Resource["kind"], string> = {
  host: "Host",
  device: "Device",
  service: "Service",
};

export function resourceTypeLabel(resource: Pick<Resource, "kind" | "app" | "agent">): string {
  return (
    resource.agent?.platform?.trim() ||
    (resource.app
      ? appDefinitions[fromSnakeCase(appKinds, resource.app)].name
      : resourceKindLabels[resource.kind])
  );
}

export function resourceOptionLabels(resources: Resource[]): ReadonlyMap<string, string> {
  const resourcesByName = new Map<string, Resource[]>();
  for (const resource of resources) {
    const group = resourcesByName.get(resource.title) ?? [];
    group.push(resource);
    resourcesByName.set(resource.title, group);
  }

  const labels = new Map<string, string>();
  for (const [name, group] of resourcesByName) {
    if (group.length === 1) {
      const [resource] = group;
      if (resource) labels.set(resource.id, name);
      continue;
    }

    const resourcesByDetail = new Map<string, Resource[]>();
    for (const resource of group) {
      const detail = resourceTypeLabel(resource);
      const matches = resourcesByDetail.get(detail) ?? [];
      matches.push(resource);
      resourcesByDetail.set(detail, matches);
    }

    for (const [detail, matches] of resourcesByDetail) {
      const sorted = matches.toSorted(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
      );
      sorted.forEach((resource, index) => {
        const ordinal = sorted.length > 1 ? ` ${index + 1}` : "";
        labels.set(resource.id, `${name} · ${detail}${ordinal}`);
      });
    }
  }

  return labels;
}
