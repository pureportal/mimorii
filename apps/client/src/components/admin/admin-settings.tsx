import { SignInSettingsPanel } from "@pureportal/auth-react";
import { useLocale } from "../../lib/locale";
import { privacyDetails } from "../../lib/privacy-details";
import { KitAuth } from "../kit-auth";
import { Card, CardContent } from "../ui/card";

export function AdminSettings() {
  const { locale } = useLocale();
  return (
    <Card>
      <CardContent className="pt-5">
        <KitAuth mode="dark">
          <SignInSettingsPanel privacyDetails={privacyDetails[locale]} />
        </KitAuth>
      </CardContent>
    </Card>
  );
}
