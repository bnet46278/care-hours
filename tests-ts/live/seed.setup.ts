// Puts the test data the live tests need into the care-hours-test Supabase project:
// each test user's profile (with the right role), plus one client record and one patient owned by the
// caregiver, so the test client has a caregiver to see. Safe to run more than once.
// Runs automatically as part of the live-setup project (npm run test:live).
import { test as setup, expect } from "@playwright/test";
import { LIVE, USERS, type LiveRole } from "./live.ts";

type Session = { token: string; id: string };

setup("seed the care-hours-test data", async ({ request }) => {
  expect(LIVE.url && LIVE.anonKey, "Set TEST_SUPABASE_URL and TEST_SUPABASE_ANON_KEY in tests-ts/.env.test").toBeTruthy();

  async function signIn(role: LiveRole): Promise<Session> {
    const { email, password } = USERS[role];
    expect(email && password, `Set the test ${role}'s email and password in tests-ts/.env.test`).toBeTruthy();
    const res = await request.post(`${LIVE.url}/auth/v1/token?grant_type=password`, {
      headers: { apikey: LIVE.anonKey, "Content-Type": "application/json" },
      data: { email, password },
    });
    expect(res.ok(), `Signing in as ${email} failed: ${await res.text()}`).toBeTruthy();
    const j = await res.json();
    return { token: j.access_token, id: j.user.id };
  }

  async function upsert(s: Session, table: string, row: object, conflict: string, merge: boolean) {
    const res = await request.post(`${LIVE.url}/rest/v1/${table}?on_conflict=${conflict}`, {
      headers: {
        apikey: LIVE.anonKey,
        Authorization: `Bearer ${s.token}`,
        "Content-Type": "application/json",
        Prefer: `resolution=${merge ? "merge-duplicates" : "ignore-duplicates"},return=minimal`,
      },
      data: row,
    });
    expect(res.ok(), `Seeding ${table} failed: ${await res.text()}`).toBeTruthy();
  }

  const caregiver = await signIn("caregiver");
  const client = await signIn("client");
  const clientEmail = USERS.client.email.toLowerCase();

  // Each user sets their own profile, with the right role
  await upsert(caregiver, "profiles",
    { id: caregiver.id, display_name: "Test Caregiver", email: USERS.caregiver.email.toLowerCase(), role: "caregiver" }, "id", true);
  await upsert(client, "profiles",
    { id: client.id, display_name: "Test Client", email: clientEmail, role: "client" }, "id", true);

  // The caregiver owns a client record (with the client's email) and a patient linked to it
  await upsert(caregiver, "clients",
    { owner: caregiver.id, id: "test-client-1", name: "Test Client", email: clientEmail }, "id", false);
  await upsert(caregiver, "patients",
    { owner: caregiver.id, id: "test-patient-1", person: "Test Patient", client_id: "test-client-1" }, "owner,id", false);

  // The caregiver shares that patient's hours with the client, so the client's caregiver picker shows
  await upsert(caregiver, "shares",
    { owner: caregiver.id, viewer_email: clientEmail, person: "Test Patient" }, "owner,viewer_email,person", false);

  // A shift for that patient, 9 to 11 today (local time), so the hours boxes have something to show.
  // Moved to today on every run, so it's always in the week the chart opens on.
  const start = new Date(); start.setHours(9, 0, 0, 0);
  const end = new Date(start); end.setHours(11);
  await upsert(caregiver, "shifts",
    { owner: caregiver.id, id: "test-shift-1", start_at: start.toISOString(), end_at: end.toISOString(),
      person: "Test Patient", note: "", deleted: false, updated_at: new Date().toISOString() }, "owner,id", true);
});
