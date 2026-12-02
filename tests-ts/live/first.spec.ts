// One live spec for both roles. Shared checks run for everyone; role-specific checks only for that role.
// Run both roles:   npm run test:live
// Run one user:     $env:TEST_USER_EMAIL="bnet46278@gmail.com"; npm run test:live
import { test, expect, USERS, type LiveRole } from "./live.ts";

// What each role should see
const TABS: Record<LiveRole, { sees: string; hidden: string }> = {
  caregiver: { sees: "Patients", hidden: "Caregivers" },
  client: { sees: "Caregivers", hidden: "Patients" },
};

const only = (process.env.TEST_USER_EMAIL ?? "").toLowerCase();
const roles = (Object.keys(USERS) as LiveRole[]).filter(r => !only || USERS[r].email.toLowerCase() === only);
if (only && roles.length === 0) {
  throw new Error(`TEST_USER_EMAIL must be one of: ${Object.values(USERS).map(u => u.email).join(", ")}`);
}

for (const role of roles) {
  test.describe(`as the test ${role}`, () => {
    test.use({ storageState: USERS[role].file });

    // Shared: runs for every role
    test("the app opens", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveTitle("Care Hours");
      await expect(page.getByRole("tab", { name: "Care Hours" })).toBeVisible();
    });

    // Role-specific: the tabs this role should and should not see
    test("shows the right tabs", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("tab", { name: TABS[role].sees })).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole("tab", { name: TABS[role].hidden })).toBeHidden();
    });

    // Only for one role
    if (role === "client") {
      test("the caregiver picker shows by default, on the Care Hours tab", async ({ page }) => {
        await page.goto("/");
        await expect(page.getByRole("tab", { name: "Care Hours" })).toHaveAttribute("aria-selected", "true", { timeout: 15000 });
        await expect(page.locator("#ownerPick")).toBeVisible();
      });

      test("the Caregivers tab hides the caregiver picker and Hours by caregiver", async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("#ownerPick")).toBeVisible({ timeout: 15000 });
        await page.getByRole("tab", { name: "Caregivers" }).click();
        await expect(page.getByRole("tab", { name: "Caregivers" })).toHaveAttribute("aria-selected", "true");
        await expect(page.locator("#ownerPick")).toBeHidden();
        await expect(page.getByText("Hours by caregiver")).toBeHidden();
      });
    }

    if (role === "caregiver") {
      test("the patient picker shows by default, on the Care Hours tab", async ({ page }) => {
        await page.goto("/");
        await expect(page.getByRole("tab", { name: "Care Hours" })).toHaveAttribute("aria-selected", "true", { timeout: 15000 });
        await expect(page.locator("#myPatient")).toBeVisible();
      });

      test("the Patients tab hides the patient picker and Hours by patient, and shows the patients card", async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("#myPatient")).toBeVisible({ timeout: 15000 });
        await expect(page.getByText("Hours by patient")).toBeVisible();
        await page.getByRole("tab", { name: "Patients" }).click();
        await expect(page.getByRole("tab", { name: "Patients" })).toHaveAttribute("aria-selected", "true");
        await expect(page.locator("#myPatient")).toBeHidden();
        await expect(page.getByText("Hours by patient")).toBeHidden();
        await expect(page.locator("#patientsCard")).toBeVisible();
      });
    }
  });
}
