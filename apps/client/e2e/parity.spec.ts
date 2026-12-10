import { appRoutes } from "@mimorii/contracts";
import { expect, test } from "@pureportal/parity/playwright";
import { signInNewAccount } from "./accounts.ts";

test.use({ parityAllow: ["/auth/setup/recover"] });

const PAGES = [
  appRoutes.overview,
  appRoutes.checks,
  appRoutes.agents,
  appRoutes.logs,
  appRoutes.logAlerts,
  appRoutes.logSources,
  appRoutes.maintenance,
  appRoutes.alertChannels,
  appRoutes.alertRules,
  appRoutes.alertHistory,
  appRoutes.traffic,
  appRoutes.reports,
  appRoutes.serviceGoals,
  appRoutes.dashboards,
  appRoutes.auditLog,
  appRoutes.team,
  appRoutes.account,
  appRoutes.plan,
  "/settings/connected-apps",
  "/settings/access-tokens",
  "/settings/webhooks",
];

test("the signed-in UI uses only agent-reachable operations", async ({ page }) => {
  const endTour = page.getByRole("alertdialog").getByRole("button", { name: "End tour" });
  await page.addLocatorHandler(endTour, () => endTour.click());
  await signInNewAccount(page);

  await page.goto(appRoutes.resources);
  await page.getByRole("button", { name: "Add resource" }).first().click();
  await page.getByRole("button", { name: "Service" }).click();
  await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Checkout API");
  await page.getByRole("dialog").getByRole("button", { name: "Add resource" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("link", { name: "Checkout API" }).first().click();
  await expect(page).toHaveURL(/\/resources\//);

  await page.goto(appRoutes.incidents);
  await page.getByRole("button", { name: "Declare incident" }).first().click();
  await page.getByRole("dialog").getByLabel("Title", { exact: true }).fill("Checkout errors");
  await page.getByRole("dialog").getByText("Checkout API").click();
  await page
    .getByRole("dialog")
    .getByLabel("Update", { exact: true })
    .fill("Payments fail for some requests.");
  await page.getByRole("dialog").getByRole("button", { name: "Declare incident" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.goto(appRoutes.heartbeats);
  await page.getByRole("button", { name: "Add heartbeat" }).first().click();
  await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Nightly backup");
  await page
    .getByRole("dialog")
    .getByLabel("Resource", { exact: true })
    .selectOption({ label: "Checkout API" });
  await page.getByRole("dialog").getByRole("button", { name: "Add heartbeat" }).click();
  await page
    .getByRole("dialog", { name: "Heartbeat endpoints" })
    .getByRole("button", { name: "Done" })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.goto(appRoutes.statusPages);
  await page.getByRole("button", { name: "Create status page" }).first().click();
  await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Public status");
  await page.getByRole("dialog").getByLabel("Address", { exact: true }).fill("public-status");
  await page.getByRole("dialog").getByRole("button", { name: "Checkout API" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create status page" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
});
