import { appRoutes } from "@mimorii/contracts";
import { expect, test } from "@playwright/test";
import { signInNewAccount } from "./accounts.ts";

test("a passkey created in account security signs the user back in", async ({ page }) => {
  const endTour = page.getByRole("alertdialog").getByRole("button", { name: "End tour" });
  await page.addLocatorHandler(endTour, () => endTour.click());
  await page.addInitScript(() => {
    PublicKeyCredential.isConditionalMediationAvailable = async () => false;
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await signInNewAccount(page);
  await page.getByLabel("Passkey name").fill("E2E passkey");
  await page.getByRole("button", { name: "Create passkey" }).click();
  await expect(page.getByRole("button", { name: "Remove passkey" })).toBeVisible();
  const registered = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
  expect(registered.credentials).toHaveLength(1);

  await page.getByRole("button", { name: "Sign out" }).first().click();
  await page.getByRole("button", { name: "Sign in with passkey" }).click();
  await expect(page).toHaveURL(new RegExp(`${appRoutes.account}$`));
  await expect(page.getByRole("button", { name: "Remove passkey" })).toBeVisible();
  const used = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
  expect(used.credentials[0]!.signCount).toBeGreaterThan(registered.credentials[0]!.signCount);
});
