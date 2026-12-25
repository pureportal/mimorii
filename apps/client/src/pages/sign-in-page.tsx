import { SignInScreen } from "@pureportal/auth-react";
import { Navigate, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { KitAuthPage } from "../components/kit-auth";
import { LoadingState } from "../components/page-state";
import { useAuth } from "../lib/auth";
import type { PublicOutletContext } from "../lib/public-theme";
import { safeReturnPath } from "../lib/return-path";
import { useSetupStep } from "../lib/setup-step";
import { applicationRuntime } from "../lib/runtime";
import { NativeSignIn } from "./native-sign-in";

export function SignInPage() {
  const { theme } = useOutletContext<PublicOutletContext>();
  const [params] = useSearchParams();
  const returnTo = safeReturnPath(params.get("returnTo"));
  const { session, profileReady, refreshIdentity } = useAuth();
  const navigate = useNavigate();
  const androidClient = applicationRuntime === "android-client";
  const setupStep = useSetupStep(!androidClient);

  if (!profileReady) return <LoadingState />;
  if (session) return <Navigate to={returnTo ?? "/app"} replace />;
  if (androidClient) return <NativeSignIn />;
  if (setupStep === undefined) return <LoadingState />;
  if (setupStep === "owner") return <Navigate to="/setup" replace />;

  const finish = async () => {
    await refreshIdentity();
    await navigate(returnTo ?? "/app", { replace: true });
  };

  return (
    <KitAuthPage mode={theme}>
      <SignInScreen
        createAccount={params.has("create")}
        onSignedIn={() => void finish()}
        returnTo={returnTo ?? "/app"}
      />
    </KitAuthPage>
  );
}
