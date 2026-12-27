import { test, expect } from "@playwright/test";
import { createForeignBandFixture, type ForeignBandFixture } from "./helpers/http-band-fixture";
import { removeE2eBandAndOwner } from "./helpers/e2e-teardown";

// test-plan risk #2: members must only see bands they belong to.
//
// Setup:
// - Another user + band are created in the background via HTTP (not in this browser).
// - This browser uses the saved E2E login from auth.setup.ts — a different user.
//
// Assert:
// - That user’s dashboard does not list the other band.
// - Opening /bands/{other-band-id} shows “Not found”, not the band name.
test.describe("band membership boundary", () => {
  let someoneElsesBand: ForeignBandFixture | undefined;

  test.afterEach(async () => {
    if (!someoneElsesBand) {
      return;
    }
    await removeE2eBandAndOwner({
      bandIds: [someoneElsesBand.bandId],
      ownerEmails: [someoneElsesBand.ownerEmail],
    });
    someoneElsesBand = undefined;
  });

  test("signed-in user cannot see another member's band on the dashboard or by URL", async ({ page }) => {
    someoneElsesBand = await createForeignBandFixture();
    test.info().annotations.push({
      type: "test-data",
      description: `other-band:${someoneElsesBand.bandId} owner:${someoneElsesBand.ownerEmail}`,
    });

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Bands", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: someoneElsesBand.bandName })).toHaveCount(0);

    await page.goto(`/bands/${someoneElsesBand.bandId}`);
    await expect(page.getByText("Not found")).toBeVisible();
    await expect(page.getByRole("heading", { name: someoneElsesBand.bandName })).toHaveCount(0);
  });
});
