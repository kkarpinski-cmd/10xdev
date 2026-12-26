import { test as setup, expect } from "@playwright/test";

const authFile = "playwright/.auth/user.json";

async function waitForAstroIslands(page: import("@playwright/test").Page) {
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
}

setup("sign in once and save the session", async ({ page }) => {
  const username = process.env.E2E_USERNAME;
  const password = process.env.E2E_PASSWORD;
  if (!username || !password) {
    throw new Error("Set E2E_USERNAME and E2E_PASSWORD (see context/foundation/test-stack.md, ## E2E)");
  }

  await page.goto("/auth/signin");
  await waitForAstroIslands(page);

  await expect(async () => {
    await page.getByLabel("Email").fill("");
    await page.getByLabel("Email").fill(username);
    await page.getByLabel("Password", { exact: true }).fill("");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/auth/signin"), { timeout: 5_000 });
  }).toPass();

  // An account from before names existed is asked for one once.
  if (new URL(page.url()).pathname === "/account/name") {
    await waitForAstroIslands(page);
    await page.getByLabel("Name").fill("E2E User");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/dashboard");
  }

  await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();

  await page.context().storageState({ path: authFile });
});
