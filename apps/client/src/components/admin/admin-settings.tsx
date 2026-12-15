import { SignInSettingsPanel } from "@pureportal/auth-react";
import { KitAuth } from "../kit-auth";
import { Card, CardContent } from "../ui/card";

export function AdminSettings() {
  return (
    <Card>
      <CardContent className="pt-5">
        <KitAuth mode="dark">
          <SignInSettingsPanel />
        </KitAuth>
      </CardContent>
    </Card>
  );
}
