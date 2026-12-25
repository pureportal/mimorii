import { SignInSettingsPanel } from "@pureportal/auth-react";
import { analyticsConfig } from "../../lib/analytics";
import { privacyDetails } from "../../lib/privacy-details";
import { KitAuth } from "../kit-auth";
import { Card, CardContent } from "../ui/card";

export function AdminSettings() {
  return (
    <Card>
      <CardContent className="pt-5">
        <KitAuth mode="dark">
          <SignInSettingsPanel privacyDetails={privacyDetails} analytics={analyticsConfig} />
        </KitAuth>
      </CardContent>
    </Card>
  );
}
