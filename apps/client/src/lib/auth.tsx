import type { Identity, Team, User } from "../api/client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, getServerUrl, jsonBody } from "./api";
import { authClient } from "./auth-client";
import { signOutNative } from "./native-sign-in";
import { revokePushOnLogout } from "./push-notifications";
import { applicationRuntime } from "./runtime";

const TEAM_KEY = "mimorii.team";

interface AuthContextValue {
  session: Identity | null;
  profileReady: boolean;
  activeTeam: Team | null;
  setActiveTeamId: (id: string) => void;
  refreshIdentity: () => Promise<void>;
  acknowledgeTour: (tourId: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Identity | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [activeTeamId, setActiveTeamId] = useState(() => localStorage.getItem(TEAM_KEY));

  const refreshIdentity = useCallback(async () => {
    try {
      const identity = await api<Identity>("/v1/me");
      setSession(identity);
      setActiveTeamId((current) =>
        identity.teams.some((team) => team.id === current)
          ? current
          : (identity.teams[0]?.id ?? null)
      );
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
      setSession(null);
    } finally {
      setProfileReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshIdentity().catch(() => undefined);
  }, [refreshIdentity]);

  useEffect(() => {
    if (activeTeamId) localStorage.setItem(TEAM_KEY, activeTeamId);
    else localStorage.removeItem(TEAM_KEY);
  }, [activeTeamId]);

  const acknowledgeTour = useCallback(async (tourId: string) => {
    const user = await api<User>("/v1/tour-acknowledgements", {
      method: "POST",
      ...jsonBody({ tourId }),
    });
    setSession((current) =>
      current && current.user.id === user.id ? { ...current, user } : current
    );
  }, []);

  const logout = useCallback(async () => {
    revokePushOnLogout();
    if (applicationRuntime === "android-client") await signOutNative(getServerUrl());
    else await authClient.signOut();
    setSession(null);
    setActiveTeamId(null);
  }, []);

  const activeTeam =
    session?.teams.find((team) => team.id === activeTeamId) ?? session?.teams[0] ?? null;

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profileReady,
      activeTeam,
      setActiveTeamId,
      refreshIdentity,
      acknowledgeTour,
      logout,
    }),
    [acknowledgeTour, activeTeam, logout, profileReady, refreshIdentity, session]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
