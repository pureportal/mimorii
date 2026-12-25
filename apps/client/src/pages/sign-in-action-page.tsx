import { AuthActionPage } from "@pureportal/auth-react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { KitAuthPage } from "../components/kit-auth";
import { appRoutes } from "../lib/app-navigation";
import { useAuth } from "../lib/auth";
import type { PublicOutletContext } from "../lib/public-theme";

export function SignInActionPage() {
  const { theme } = useOutletContext<PublicOutletContext>();
  const { refreshIdentity } = useAuth();
  const navigate = useNavigate();

  const enter = async (destination: string) => {
    await refreshIdentity();
    await navigate(destination === "/" ? "/app" : destination, { replace: true });
  };

  return (
    <KitAuthPage mode={theme}>
      <AuthActionPage
        signInUrl="/sign-in"
        securityUrl={appRoutes.account}
        onSignedIn={(destination) => void enter(destination)}
      />
    </KitAuthPage>
  );
}
