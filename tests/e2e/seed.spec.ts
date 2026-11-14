import { test, expect } from "@playwright/test";

// Seed: cross-cutting auth-redirect gate (quality gate §5; mirrors scripts/smoke.mjs).
// Signed-out path — do not use the shared storageState session.
test.use({ storageState: { cookies: [], origins: [] } });

test("anonymous user is redirected to sign-in when opening the dashboard", async ({ page }) => {
  await page.goto("/dashboard");

  await expect(page).toHaveURL(/\/auth\/signin/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});
