import { SetupScreen } from "@pureportal/auth-react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useOutletContext } from "react-router-dom";
import { KitAuthPage } from "../components/kit-auth";
import { useAuth } from "../lib/auth";
import { useLocale } from "../lib/locale";
import { privacyDetails } from "../lib/privacy-details";
import type { PublicOutletContext } from "../lib/public-theme";
import { authConfigKey } from "../lib/setup-step";

export function SetupPage() {
  const { theme } = useOutletContext<PublicOutletContext>();
  const { locale } = useLocale();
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
      <SetupScreen privacyDetails={privacyDetails[locale]} onSignedIn={() => void finish()} />
    </KitAuthPage>
  );
}
