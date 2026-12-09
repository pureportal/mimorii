import "@pureportal/auth-react/styles.css";
import { AuthThemeProvider, type AuthTokens, type LegalLinks } from "@pureportal/auth-react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { authClient } from "../lib/auth-client";
import { useLocale } from "../lib/locale";

export const legalLinks: LegalLinks = { terms: "/terms", privacy: "/privacy", imprint: "/imprint" };

const shared = {
  logo: "/icon.svg",
  radius: "12px",
  fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
};

const light: AuthTokens = {
  ...shared,
  accent: "#6752bf",
  foreground: "#17152f",
  background: "#fffefa",
};
const dark: AuthTokens = {
  ...shared,
  accent: "#a892ff",
  foreground: "#f7f3ee",
  background: "#151827",
};

export function KitAuth({ mode, children }: { mode: "light" | "dark"; children: ReactNode }) {
  const { locale } = useLocale();
  const navigate = useNavigate();
  return (
    <AuthThemeProvider
      client={authClient}
      locale={locale}
      mode={mode}
      light={light}
      dark={dark}
      navigate={(url) => {
        if (url.startsWith("/")) void navigate(url);
        else window.location.assign(url);
      }}
    >
      {children}
    </AuthThemeProvider>
  );
}

export function KitAuthPage({ mode, children }: { mode: "light" | "dark"; children: ReactNode }) {
  return (
    <main className="flex justify-center px-5 py-10 sm:py-16">
      <div className="w-full max-w-md">
        <KitAuth mode={mode}>{children}</KitAuth>
      </div>
    </main>
  );
}
