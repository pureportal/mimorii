import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PersonalDataCard } from "./personal-data-card";

const { apiBlobMock } = vi.hoisted(() => ({ apiBlobMock: vi.fn() }));

vi.mock("../lib/api", () => ({ apiBlob: apiBlobMock }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("PersonalDataCard", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal(
      "URL",
      class extends URL {
        static override createObjectURL = vi.fn(() => "blob:personal-data");
        static override revokeObjectURL = vi.fn();
      }
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("downloads the personal data export", async () => {
    apiBlobMock.mockResolvedValue(new Blob(["{}"], { type: "application/json" }));
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    render(<PersonalDataCard />);

    fireEvent.click(screen.getByRole("button", { name: "Download my data" }));

    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(apiBlobMock).toHaveBeenCalledWith("/v1/personal-data-exports");
  });
});
