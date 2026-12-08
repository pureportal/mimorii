import { describe, expect, it } from "vitest";
import { resourceOptionLabels, resourceTypeLabel } from "./resource-option-labels";
import type { Resource } from "../api/client";
import { testResource } from "../test/resources";

describe("resourceTypeLabel", () => {
  it("names connected apps by their app type", () => {
    const lifie = { ...createResource({ id: "app-1", title: "Family" }), app: "lifie" as const };

    expect(resourceTypeLabel(lifie)).toBe("Lifie");
    expect(resourceTypeLabel(createResource({ id: "host-1", title: "Database" }))).toBe("Host");
  });
});

describe("resourceOptionLabels", () => {
  it("keeps unique resource names concise", () => {
    const resource = createResource({ id: "host-1", title: "Database" });

    expect(resourceOptionLabels([resource]).get(resource.id)).toBe("Database");
  });

  it("uses the platform to distinguish resources with the same name", () => {
    const linux = createResource({
      id: "host-1",
      title: "Application server",
      agent: { platform: "Linux" },
    });
    const windows = createResource({
      id: "host-2",
      title: "Application server",
      agent: { platform: "Windows 11" },
    });

    const labels = resourceOptionLabels([linux, windows]);

    expect(labels.get(linux.id)).toBe("Application server · Linux");
    expect(labels.get(windows.id)).toBe("Application server · Windows 11");
  });

  it("numbers otherwise identical choices in creation order", () => {
    const newer = createResource({
      id: "host-2",
      title: "Archive server",
      createdAt: "2026-08-26T12:00:00.000Z",
    });
    const older = createResource({
      id: "host-1",
      title: "Archive server",
      createdAt: "2026-08-25T12:00:00.000Z",
    });

    const labels = resourceOptionLabels([newer, older]);

    expect(labels.get(older.id)).toBe("Archive server · Host 1");
    expect(labels.get(newer.id)).toBe("Archive server · Host 2");
  });
});

function createResource(
  overrides: Pick<Resource, "id" | "title"> & {
    agent?: { platform: string };
    createdAt?: string;
  }
): Resource {
  return testResource(overrides.id, overrides.title, {
    kind: "host",
    agent: overrides.agent
      ? {
          id: `agent-${overrides.id}`,
          kind: "desktop",
          status: "online",
          platform: overrides.agent.platform,
          version: null,
          lastSeenAt: null,
        }
      : null,
    checksPassing: 1,
    checksTotal: 1,
    createdAt: overrides.createdAt ?? "2026-08-25T12:00:00.000Z",
  });
}
