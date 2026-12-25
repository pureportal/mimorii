import { createAuthClient } from "@pureportal/auth-react";
import { getServerUrl } from "./api";
import { applicationRuntime } from "./runtime";

export const authClient = createAuthClient({
  fetch: (input, init) =>
    fetch(
      applicationRuntime === "android-client" ? new URL(String(input), getServerUrl()) : input,
      init
    ),
});
