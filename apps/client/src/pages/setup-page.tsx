import { SetupScreen } from "@pureportal/auth-react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { KitAuthPage } from "../components/kit-auth";
import { useAuth } from "../lib/auth";
import type { PublicOutletContext } from "../lib/public-theme";

export function SetupPage() {
  const { theme } = useOutletContext<PublicOutletContext>();
  const { refreshIdentity } = useAuth();
  const navigate = useNavigate();

  const finish = async () => {
    await refreshIdentity();
    await navigate("/app", { replace: true });
  };

  return (
    <KitAuthPage mode={theme}>
      <SetupScreen onSignedIn={() => void finish()} />
    </KitAuthPage>
  );
}
