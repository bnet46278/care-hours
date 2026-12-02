// Live tests: Care Hours against the care-hours-test Supabase project, already signed in (see auth.setup.ts).
// Run with: npm run test:live
import { test, expect, USERS } from "./live.ts";

test.describe("as the test caregiver", () => {
  test.use({ storageState: USERS.caregiver.file });

  test("opens signed in, with no code to type", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#account")).toContainText(`Signed in as ${USERS.caregiver.email}`);
  });
});

test.describe("as the test client", () => {
  test.use({ storageState: USERS.client.file });

  test("opens signed in, with no code to type", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#account")).toContainText(`Signed in as ${USERS.client.email}`);
  });
});
