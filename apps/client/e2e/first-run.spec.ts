import { createHash, randomBytes } from "node:crypto";
import { appRoutes } from "@mimorii/contracts";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { parityEnvironment } from "./environment.ts";

async function query(text: string, values: unknown[] = []): Promise<void> {
  const pool = new pg.Pool({ connectionString: parityEnvironment.DATABASE_URL });
  try {
    await pool.query(text, values);
  } finally {
    await pool.end();
  }
}

async function setupToken(): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await query(
    "INSERT INTO auth_setup_tokens (token_hash, expires_at) VALUES ($1, now() + interval '1 hour')",
    [createHash("sha256").update(token).digest("base64url")]
  );
  return token;
}

test("the first owner sets up sign-in and can change it later", async ({ page }) => {
  const endTour = page.getByRole("alertdialog").getByRole("button", { name: "End tour" });
  await page.addLocatorHandler(endTour, () => endTour.click());

  const token = await setupToken();
  await page.goto("/sign-in");
  await expect(page).toHaveURL(/\/setup$/);

  await page.goto("/");
  await page.goto(`/setup#token=${token}`);
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Name").fill("Owner");
  await page.getByRole("button", { name: "Create account" }).click();

  await page.getByRole("radio", { name: "Only me and my household" }).check();
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/app/);
  const config = await page.request.get("/auth/config");
  expect(await config.json()).toMatchObject({ setup: null, registration: "closed" });

  await query("UPDATE auth_settings SET operator = NULL");
  await expect
    .poll(async () => (await (await page.request.get("/auth/config")).json()).setup, {
      timeout: 10_000,
    })
    .toBe("settings");
  await page.goto("/app");
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByRole("radio", { name: "Other people too" })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Only me and my household" })).not.toBeChecked();
  await page.getByRole("radio", { name: "Only me and my household" }).check();
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/app/);

  await page.goto(appRoutes.platformSettings);
  await expect(page.getByRole("radio", { name: "Only me and my household" })).toBeChecked();
  await page.getByRole("radio", { name: "Other people too" }).check();
  const operator = page.getByRole("group", { name: "Operator" });
  await operator.getByLabel("Name or company").fill("Example Operator");
  await operator.getByLabel("Postal address").fill("Example Street 1, 12345 Example");
  await operator.getByLabel("Email address").fill("operator@example.com");
  for (const name of ["Terms", "Privacy Policy"]) {
    const document = operator.getByRole("group", { name });
    await document.getByLabel("Link").check();
    await document.getByRole("textbox", { name }).fill("https://example.com/legal");
  }
  await page.getByRole("radio", { name: "Anyone can create an account" }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Nobody could create an account this way." })
  ).toBeVisible();
  await page.getByLabel("Mail server").fill("127.0.0.1");
  await page.getByLabel("Sender address").fill("mimorii@example.com");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await (await page.request.get("/auth/config")).json()).registration)
    .toBe("open");
});
