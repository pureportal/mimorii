import type { User } from "../api/client";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./auth";
import { testTeam } from "../test/teams";

const { apiMock, signOutMock, revokePushOnLogoutMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  signOutMock: vi.fn(),
  revokePushOnLogoutMock: vi.fn(),
}));

vi.mock("./api", async () => {
  const actual = await vi.importActual<typeof import("./api")>("./api");
  return {
    ApiError: actual.ApiError,
    api: apiMock,
    getServerUrl: () => "http://localhost:3000/api",
    jsonBody: (value: unknown) => ({ body: JSON.stringify(value) }),
  };
});
vi.mock("./auth-client", () => ({ authClient: { signOut: signOutMock } }));
vi.mock("./push-notifications", () => ({ revokePushOnLogout: revokePushOnLogoutMock }));

const team = testTeam("team-1", "Operations", "owner");

describe("AuthProvider", () => {
  beforeEach(() => {
    localStorage.clear();
    apiMock.mockReset();
    signOutMock.mockReset().mockResolvedValue({ switchedTo: null });
    revokePushOnLogoutMock.mockReset();
  });

  afterEach(cleanup);

  it("loads the signed-in profile before exposing tour acknowledgements", async () => {
    const identity = deferred<{ user: User; teams: [typeof team] }>();
    apiMock
      .mockReturnValueOnce(identity.promise)
      .mockResolvedValueOnce(user(["overview", "checks"]));

    render(
      <AuthProvider>
        <ProfileState />
      </AuthProvider>
    );

    expect(screen.getByTestId("profile-ready")).toHaveTextContent("false");
    identity.resolve({ user: user(["overview"]), teams: [team] });
    await waitFor(() => expect(screen.getByTestId("profile-ready")).toHaveTextContent("true"));
    expect(screen.getByTestId("acknowledged-tours")).toHaveTextContent("overview");
    expect(apiMock).toHaveBeenNthCalledWith(1, "/v1/me");

    fireEvent.click(screen.getByRole("button", { name: "Acknowledge checks" }));
    await waitFor(() =>
      expect(screen.getByTestId("acknowledged-tours")).toHaveTextContent("overview,checks")
    );
    expect(apiMock).toHaveBeenNthCalledWith(2, "/v1/tour-acknowledgements", {
      method: "POST",
      body: JSON.stringify({ tourId: "checks" }),
    });
  });

  it("treats an unauthorized profile request as signed out", async () => {
    const { ApiError } = await vi.importActual<typeof import("./api")>("./api");
    apiMock.mockRejectedValue(new ApiError(401, "Sign in required"));

    render(
      <AuthProvider>
        <ProfileState />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId("profile-ready")).toHaveTextContent("true"));
    expect(screen.getByTestId("acknowledged-tours")).toBeEmptyDOMElement();
  });

  it("signs out of the session and this device's push registration", async () => {
    apiMock.mockResolvedValue({ user: user([]), teams: [team] });

    render(
      <AuthProvider>
        <ProfileState />
        <SignOut />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("profile-ready")).toHaveTextContent("true"));

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(signOutMock).toHaveBeenCalledOnce());
    expect(revokePushOnLogoutMock).toHaveBeenCalledOnce();
    await waitFor(() => expect(localStorage.getItem("mimorii.team")).toBeNull());
  });
});

function ProfileState() {
  const { session, profileReady, acknowledgeTour } = useAuth();
  return (
    <>
      <span data-testid="profile-ready">{String(profileReady)}</span>
      <span data-testid="acknowledged-tours">{session?.user.acknowledgedTourIds.join(",")}</span>
      <button type="button" onClick={() => void acknowledgeTour("checks")}>
        Acknowledge checks
      </button>
    </>
  );
}

function SignOut() {
  const { logout } = useAuth();
  return (
    <button type="button" onClick={() => void logout()}>
      Sign out
    </button>
  );
}

function user(acknowledgedTourIds: string[]): User {
  return {
    id: "user-1",
    email: "user@example.com",
    name: "User",
    isGlobalAdmin: false,
    acknowledgedTourIds,
    createdAt: "2026-08-14T08:00:00.000Z",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
