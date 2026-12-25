import { Analytics } from "@pureportal/analytics/react";
import { useEffect } from "react";
import { matchPath, useLocation } from "react-router-dom";
import { analyticsConfig } from "../lib/analytics";
import { useLocale } from "../lib/locale";
import { useOperatorLegal } from "../lib/operator-legal";
import { Button, type ButtonProps } from "./ui/button";

const routes = ["/invite/:token", "/status/:id/:slug", "/dashboard/:id/:slug"];
const quietRoutes = ["/status/*", "/dashboard/*", "/oauth/*", "/setup", "/sign-in/action"];

export function UsageAnalytics() {
  const { pathname } = useLocation();
  const { documentLocale } = useLocale();
  const legal = useOperatorLegal();
  const showsTeamData = matchPath("/app/*", pathname) !== null;
  useEffect(() => {
    document.body.toggleAttribute("data-analytics-mask", showsTeamData);
  }, [showsTeamData]);
  return (
    <Analytics
      config={analyticsConfig}
      name={legal?.operator ?? "Mimorii"}
      locale={documentLocale}
      privacyUrl={legal?.privacy}
      notice={!quietRoutes.some((route) => matchPath(route, pathname))}
      routes={routes}
    />
  );
}

export function PrivacySettingsButton(props: ButtonProps) {
  return analyticsConfig ? <Button type="button" data-analytics-settings {...props} /> : null;
}
