// Signs in to the care-hours-test Supabase project once per run, with a password (no emailed code), and saves
// each test user's session where Care Hours keeps it (localStorage "care-hours-auth"). Live tests load that
// saved state, so they open the app already signed in.
//
// The test users are made once in the Supabase dashboard of care-hours-test:
//   Authentication -> Users -> Add user -> Create new user, with a password and "Auto Confirm User" ticked.
// Their emails and passwords go in tests-ts/.env.test (see .env.test.example). That file is never committed.
import { test as setup, expect } from "@playwright/test";
import * as fs from "fs";
import { AUTH_DIR, LIVE, USERS, type LiveRole } from "./live.ts";

for (const role of Object.keys(USERS) as LiveRole[]) {
  setup(`sign in as the test ${role}`, async ({ request }) => {
    const { email, password, file } = USERS[role];
    expect(LIVE.url, "Set TEST_SUPABASE_URL in tests-ts/.env.test").toBeTruthy();
    expect(LIVE.anonKey, "Set TEST_SUPABASE_ANON_KEY in tests-ts/.env.test").toBeTruthy();
    expect(email && password, `Set the test ${role}'s email and password in tests-ts/.env.test`).toBeTruthy();

    const res = await request.post(`${LIVE.url}/auth/v1/token?grant_type=password`, {
      headers: { apikey: LIVE.anonKey, "Content-Type": "application/json" },
      data: { email, password },
    });
    expect(res.ok(), `Signing in as ${email} failed: ${await res.text()}`).toBeTruthy();
    const session = await res.json();

    fs.mkdirSync(AUTH_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      cookies: [],
      origins: [{ origin: "http://localhost:4173", localStorage: [{ name: "care-hours-auth", value: JSON.stringify(session) }] }],
    }, null, 2));
  });
}
