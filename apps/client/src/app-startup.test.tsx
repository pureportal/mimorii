import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { App } from "./app";

vi.mock("./pages/sign-in-page", () => ({
  SignInPage: () => <h1>Sign in</h1>,
}));

describe("startup routing", () => {
  it("routes the Android Client root directly to sign-in", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App runtime="android-client" />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(screen.queryByText("Monitoring")).not.toBeInTheDocument();
  });
});
