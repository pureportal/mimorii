import { useQuery } from "@tanstack/react-query";
import { authClient } from "./auth-client";
import { authConfigKey } from "./setup-step";

export function useOperatorLegal() {
  const config = useQuery({ queryKey: authConfigKey, queryFn: () => authClient.config() });
  return config.data?.legal ?? null;
}
