import { AuthActionPage } from "@pureportal/auth-react";
import { useRef } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { KitAuthPage, legalLinks } from "../components/kit-auth";
import { appRoutes } from "../lib/app-navigation";
import { useAuth } from "../lib/auth";
import type { PublicOutletContext } from "../lib/public-theme";
import { safeReturnPath } from "../lib/return-path";

export function SignInActionPage() {
  const { theme } = useOutletContext<PublicOutletContext>();
  const { refreshIdentity } = useAuth();
  const navigate = useNavigate();
  const leaving = useRef<Promise<void> | null>(null);

  const leave = (destination: string | null) => {
    leaving.current ??= refreshIdentity().then(() =>
      navigate(safeReturnPath(destination) ?? "/app", { replace: true })
    );
  };

  return (
    <KitAuthPage mode={theme}>
      <AuthActionPage
        signInUrl="/sign-in"
        securityUrl={appRoutes.account}
        legal={legalLinks}
        onSignedIn={leave}
        onComplete={() =>
          leave(new URLSearchParams(window.location.hash.slice(1)).get("return_to"))
        }
      />
    </KitAuthPage>
  );
}
