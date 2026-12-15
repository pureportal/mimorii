import { useQuery } from "@tanstack/react-query";
import { authClient } from "./auth-client";

export const authConfigKey = ["auth", "config"] as const;

export function useSetupStep(enabled: boolean): "owner" | "settings" | null | undefined {
  const config = useQuery({
    queryKey: authConfigKey,
    queryFn: () => authClient.config(),
    enabled,
  });
  if (!enabled || config.isError) return null;
  return config.data?.setup;
}
