import { SetupScreen } from "@pureportal/auth-react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useOutletContext } from "react-router-dom";
import { KitAuthPage } from "../components/kit-auth";
import { analyticsConfig } from "../lib/analytics";
import { useAuth } from "../lib/auth";
import { privacyDetails } from "../lib/privacy-details";
import type { PublicOutletContext } from "../lib/public-theme";
import { authConfigKey } from "../lib/setup-step";

export function SetupPage() {
  const { theme } = useOutletContext<PublicOutletContext>();
  const { refreshIdentity } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const finish = async () => {
    await queryClient.invalidateQueries({ queryKey: authConfigKey });
    await refreshIdentity();
    await navigate("/app", { replace: true });
  };

  return (
    <KitAuthPage mode={theme}>
      <SetupScreen
        privacyDetails={privacyDetails}
        analytics={analyticsConfig}
        onSignedIn={() => void finish()}
      />
    </KitAuthPage>
  );
}
