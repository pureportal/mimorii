import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { LocaleProvider } from "../lib/locale";
import { PublicLayout } from "./public-layout";

const privacyMock = vi.hoisted(() => ({
  setSettingsOpen: vi.fn(),
}));
const operatorMock = vi.hoisted(() => ({
  legal: null as Record<"operator" | "terms" | "privacy" | "imprint", string> | null,
}));
const operatorLegal = {
  operator: "Example Ltd",
  terms: "https://example.com/terms",
  privacy: "https://example.com/privacy",
  imprint: "https://example.com/imprint",
};

vi.mock("../lib/privacy", () => ({
  usePrivacy: () => ({
    analyticsConfigured: true,
    setSettingsOpen: privacyMock.setSettingsOpen,
  }),
}));

vi.mock("../lib/operator-legal", () => ({ useOperatorLegal: () => operatorMock.legal }));

describe("PublicLayout", () => {
  afterEach(cleanup);

  beforeEach(() => {
    window.localStorage.clear();
    privacyMock.setSettingsOpen.mockClear();
    operatorMock.legal = operatorLegal;
  });

  it("wraps public content in the canonical header and footer", () => {
    renderLayout();

    const header = screen.getByRole("banner");
    const footer = screen.getByRole("contentinfo");

    expect(within(header).getByRole("link", { name: "mimorii" })).toHaveAttribute("href", "/");
    const primaryNavigation = within(header).getByRole("navigation", { name: "Primary" });
    expect(primaryNavigation).toBeInTheDocument();
    expect(within(primaryNavigation).getByRole("link", { name: "MCP" })).toHaveAttribute(
      "href",
      "/mcp-integration"
    );
    expect(within(footer).getByRole("navigation", { name: "Footer" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Public content" })).toBeInTheDocument();
  });

  it("applies the selected theme to the whole public shell", () => {
    window.localStorage.setItem("mimorii.public-theme", "light");
    const { container } = renderLayout();
    const shell = container.querySelector(".public-shell");

    expect(shell).toHaveAttribute("data-theme", "light");
    fireEvent.click(screen.getByRole("button", { name: "Switch to dark theme" }));

    expect(shell).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement).toHaveAttribute("data-public-theme", "dark");
    expect(window.localStorage.getItem("mimorii.public-theme")).toBe("dark");
  });

  it("switches the public chrome language and remembers the choice", () => {
    renderLayout();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Imprint" })).toHaveAttribute(
      "href",
      operatorLegal.imprint
    );

    fireEvent.click(screen.getByRole("button", { name: "Deutsch" }));

    expect(within(footer).getByRole("link", { name: "Impressum" })).toHaveAttribute(
      "href",
      operatorLegal.imprint
    );
    expect(within(footer).getByRole("link", { name: "Datenschutz" })).toHaveAttribute(
      "href",
      operatorLegal.privacy
    );
    expect(within(footer).getByRole("link", { name: "Nutzungsbedingungen" })).toHaveAttribute(
      "href",
      operatorLegal.terms
    );
    expect(document.documentElement).toHaveAttribute("lang", "de");
    expect(window.localStorage.getItem("mimorii.locale")).toBe("de");
  });

  it("links no legal documents while the operator has provided none", () => {
    operatorMock.legal = null;
    renderLayout();

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).queryByRole("link", { name: "Terms" })).not.toBeInTheDocument();
  });

  it("keeps the public chrome visible while route content loads", () => {
    renderLayout(<SuspendedContent />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });
});

function renderLayout(content: ReactNode = <h1>Public content</h1>) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <LocaleProvider>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={content} />
          </Route>
        </Routes>
      </LocaleProvider>
    </MemoryRouter>
  );
}

function SuspendedContent(): never {
  throw new Promise(() => undefined);
}
