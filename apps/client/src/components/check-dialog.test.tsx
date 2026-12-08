import type { ResourceSummary } from "@mimorii/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckDialog, type CheckPayload } from "./check-dialog";

const resource: ResourceSummary = {
  id: "16b51252-64bd-4e6b-9c86-7e9a3b77a6b4",
  teamId: "9c62089f-f515-4efe-bb21-dd146b960436",
  name: "Nextcloud",
  kind: "host",
  app: null,
  description: null,
  tags: [],
  logQuery: null,
  problems: [],
  agent: null,
  status: "okay",
  checksPassing: 1,
  checksTotal: 1,
  lastCheckedAt: null,
  inMaintenance: false,
  imageUpdatedAt: null,
  createdAt: "2026-08-22T08:00:00.000Z",
};

const windowsResource: ResourceSummary = {
  ...resource,
  id: "5a6e77e0-acde-46e9-8dde-199f470f7e8f",
  name: "Windows server",
  agent: {
    id: "1887e099-1fc2-40c9-8cc3-b7f58b9a4d24",
    kind: "desktop",
    status: "never",
    platform: "windows",
    version: null,
    lastSeenAt: null,
  },
};

function enterUrl() {
  fireEvent.change(screen.getByLabelText("URL"), { target: { value: "https://example.com/" } });
}

describe("CheckDialog", () => {
  afterEach(cleanup);

  it("opens a new check with an empty name", () => {
    render(
      <CheckDialog
        open
        onOpenChange={vi.fn()}
        resources={[resource]}
        onSubmit={vi.fn(async (_payload: CheckPayload) => undefined)}
      />
    );

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
  });

  it("uses the selected type as the name when no name is entered", async () => {
    const onSubmit = vi.fn(async (_payload: CheckPayload) => undefined);

    render(<CheckDialog open onOpenChange={vi.fn()} resources={[resource]} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByRole("combobox", { name: "Type" }), {
      target: { value: "dns" },
    });
    fireEvent.change(screen.getByLabelText("Hostname"), { target: { value: "example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save check" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "DNS record" }));
  });

  it("preserves a name entered by the user", async () => {
    const onSubmit = vi.fn(async (_payload: CheckPayload) => undefined);

    render(<CheckDialog open onOpenChange={vi.fn()} resources={[resource]} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Public endpoint" },
    });
    enterUrl();
    fireEvent.click(screen.getByRole("button", { name: "Save check" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "Public endpoint" }));
  });

  it("configures the breach confirmation count per check", async () => {
    const onSubmit = vi.fn(async (_payload: CheckPayload) => undefined);

    render(<CheckDialog open onOpenChange={vi.fn()} resources={[resource]} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByText("Advanced"));
    fireEvent.change(
      screen.getByRole("spinbutton", { name: "Consecutive breaches before alert" }),
      { target: { value: "3" } }
    );
    enterUrl();
    fireEvent.click(screen.getByRole("button", { name: "Save check" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ failureThreshold: 3 }));
  });

  it("uses Windows defaults for local checks", async () => {
    const onSubmit = vi.fn(async (_payload: CheckPayload) => undefined);
    render(
      <CheckDialog open onOpenChange={vi.fn()} resources={[windowsResource]} onSubmit={onSubmit} />
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Type" }), {
      target: { value: "host" },
    });
    expect(screen.getByRole("checkbox", { name: "Load average" })).not.toBeChecked();
    expect(screen.queryByRole("textbox", { name: "Mount" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Type" }), {
      target: { value: "disk" },
    });
    expect(screen.getByRole("textbox", { name: "Mount" })).toHaveValue("C:");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Warning · %" }), {
      target: { value: "75" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save check" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Disk usage",
        type: "disk",
        config: { mount: "C:", warningPercent: 75, criticalPercent: 95 },
      })
    );
  });

  it("saves host maintenance defaults and changes from the form", async () => {
    const onSubmit = vi.fn(async (_payload: CheckPayload) => undefined);
    render(
      <CheckDialog open onOpenChange={vi.fn()} resources={[windowsResource]} onSubmit={onSubmit} />
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Type" }), { target: { value: "host" } });
    expect(screen.getByRole("checkbox", { name: "Security updates" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Software updates" })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Software updates" }));
    expect(
      screen.queryByRole("spinbutton", { name: "Update warning count" })
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Critical update count" }), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save check" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        timeoutMs: 30_000,
        config: expect.objectContaining({
          maintenance: expect.objectContaining({
            securityUpdates: true,
            softwareUpdates: false,
            securityUpdateCriticalCount: 2,
          }),
        }),
      })
    );
  });

  it.each(["", "missing-resource"])(
    "submits the first available resource when the default is %j",
    async (defaultResourceId) => {
      const onSubmit = vi.fn(async (_payload: CheckPayload) => undefined);

      render(
        <CheckDialog
          open
          onOpenChange={vi.fn()}
          resources={[resource]}
          defaultResourceId={defaultResourceId}
          onSubmit={onSubmit}
        />
      );

      expect(screen.getByRole("combobox", { name: "Resource" })).toHaveValue(resource.id);
      enterUrl();
      fireEvent.click(screen.getByRole("button", { name: "Save check" }));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ resourceId: resource.id }));
    }
  );
});
