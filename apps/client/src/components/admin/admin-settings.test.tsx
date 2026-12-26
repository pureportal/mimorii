import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../../lib/locale";
import { AdminSettings } from "./admin-settings";

const { saved, config, settings } = vi.hoisted(() => ({
  saved: [] as unknown[],
  config: {
    appName: "Mimorii",
    methods: { passkey: true, email: true, password: true },
    usernames: false,
    emailLink: true,
    registration: "open",
    rpId: "localhost",
    setup: null,
    operatorProvidesLegal: true,
    legal: null,
  },
  settings: {
    registration: "open",
    registrationDomains: [],
    methods: { passkey: true, password: true, emailCode: true, emailLink: true },
    pureportal: false,
    configured: true,
    capabilities: { passkey: true, password: true, email: true },
    required: [],
    mail: null,
    pureportalMode: "instance",
    pureportalAvailable: false,
    operatorProvidesLegal: true,
    operator: {
      name: "Example Operator",
      address: "Example Street 1, 12345 Example",
      email: "operator@example.com",
      phone: null,
      details: null,
      terms: { url: "https://example.com/terms" },
      privacy: { url: "https://example.com/privacy" },
    },
  },
}));

vi.mock("../../lib/auth-client", async () => {
  const { createAuthClient } = await import("@pureportal/auth-react");
  return {
    authClient: createAuthClient({
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : input.toString();
        if (url === "/auth/config") return Response.json(config);
        if (url !== "/auth/settings") throw new Error(`Unexpected ${url}`);
        if (init?.method === "PUT") {
          const patch = (await new Response(init.body).json()) as Record<string, unknown>;
          saved.push(patch);
          return Response.json({ ...settings, ...patch });
        }
        return Response.json(settings);
      },
    }),
  };
});

describe("AdminSettings", () => {
  afterEach(cleanup);

  it("closes registration from the sign-in settings", async () => {
    render(
      <LocaleProvider>
        <MemoryRouter>
          <AdminSettings />
        </MemoryRouter>
      </LocaleProvider>
    );

    fireEvent.click(await screen.findByRole("radio", { name: "Invited people only" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ registration: "closed" });
  });
});
