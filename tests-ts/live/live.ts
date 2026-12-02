// Shared setup for the live tests: the ones that use the real care-hours-test Supabase project instead of the
// fake database. Settings come from tests-ts/.env.test (loaded in playwright.config.ts).
//
//   test.use({ storageState: USERS.caregiver.file });   // open the app signed in as the test caregiver
//
// Every page in a live test loads config.js pointed at care-hours-test, whatever the real config.js says,
// so these tests never reach the real Care Hours project.
import * as path from "path";
import { fileURLToPath } from "url";
import { test as base, expect } from "@playwright/test";
const here = path.dirname(fileURLToPath(import.meta.url));

export const LIVE = {
  url: (process.env.TEST_SUPABASE_URL ?? "").replace(/\/+$/, ""),
  anonKey: process.env.TEST_SUPABASE_ANON_KEY ?? "",
};

export const AUTH_DIR = path.join(here, ".auth");
export const USERS = {
  caregiver: { email: process.env.TEST_CAREGIVER_EMAIL ?? "", password: process.env.TEST_CAREGIVER_PASSWORD ?? "", file: path.join(AUTH_DIR, "caregiver.json") },
  client: { email: process.env.TEST_CLIENT_EMAIL ?? "", password: process.env.TEST_CLIENT_PASSWORD ?? "", file: path.join(AUTH_DIR, "client.json") },
};
export type LiveRole = keyof typeof USERS;

export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route("**/config.js", r => r.fulfill({
      contentType: "text/javascript",
      body: `window.CARE_HOURS_CONFIG = ${JSON.stringify({ supabaseUrl: LIVE.url, supabaseAnonKey: LIVE.anonKey })};`,
    }));
    await use(context);
  },
});
export { expect };
