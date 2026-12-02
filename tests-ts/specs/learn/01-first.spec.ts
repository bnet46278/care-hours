import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Turn online sync off, so nothing reaches the real Supabase.
  await page.route("**/config.js", route =>
    route.fulfill({ contentType: "text/javascript",
      body: 'window.CARE_HOURS_CONFIG = { supabaseUrl: "", supabaseAnonKey: "" };' }));
});

test.describe("as a caregiver", () => {
  test.beforeEach(async ({ page }) => {
    // set up caregiver here (login, or whatever the app uses)
    await page.goto("/");
  });

  test("sees caregiver tabs", async ({ page }) => {
    await expect(page.getByRole("tab", { name: "Care Hours" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Patients" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Caregivers" })).toBeHidden(); // in the caregiver test

  });
});

test.describe("as a client", () => {
  test.beforeEach(async ({ page }) => {
    // set up client here
    await page.goto("/");
  });

  test("sees client tabs", async ({ page }) => {
    await expect(page.getByRole("tab", { name: "Care Hours" })).toBeVisible();    
    await expect(page.getByRole("tab", { name: "Caregivers" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Patients" })).toBeHidden();   // in the client test
  });
});

test("clocking in without a patient shows an error", async ({ page }) => {
  await page.goto("/");
  await page.locator("#clockBtn").click();
  await expect(page.locator("#clockErr")).toHaveText("Choose a patient to clock in.");
});

