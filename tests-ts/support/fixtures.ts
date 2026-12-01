// Shared setup for the Care Hours tests.
//
//   db       a fresh fake online database for each test (see fake-db.ts)
//   openApp  opens Care Hours in its own browser window, like a separate phone.
//            Options: sync (online sync on, default true), slowDb (ms each database call takes, or a function of the call), serviceWorkers,
//            cardsOpen (open the Shifts and Schedule cards, default true).
//            Windows opened in the same test share one database, so a caregiver and a payer can interact.
//
// Every window starts on Wednesday, Nov 4, 2026, 8:00 PM New York time, and the clock stays there,
// so "this week" is always Mon Nov 2 - Sun Nov 8.
import * as path from "path";
import * as fs from "fs";
import { test as base, expect, type Browser, type BrowserContext, type Page, type Locator } from "@playwright/test";
import { FakeDb, type DbQuery } from "./fake-db.ts";
import { fileURLToPath } from "url";
const here = path.dirname(fileURLToPath(import.meta.url));

const NOW = new Date("2026-11-04T20:00:00-05:00");
const FAKE_CLIENT = fs.readFileSync(path.join(here, "supabase-fake-client.js"), "utf8");
const PDF_LIB = fs.readFileSync(path.join(here, "../node_modules/jspdf/dist/jspdf.umd.min.js"), "utf8");
const PDF_TABLE = fs.readFileSync(path.join(here, "../node_modules/jspdf-autotable/dist/jspdf.plugin.autotable.min.js"), "utf8");
const SYNC_ON = 'window.CARE_HOURS_CONFIG = { supabaseUrl: "https://fake-project.supabase.co", supabaseAnonKey: "sb_publishable_test" };';
const SYNC_OFF = 'window.CARE_HOURS_CONFIG = { supabaseUrl: "", supabaseAnonKey: "" };';

/** How a window is opened. */
export interface AppOptions {
  /** Online sync on (true, the default) or off (this device only). */
  sync?: boolean;
  serviceWorkers?: "allow" | "block";
  /** Milliseconds each database answer takes to arrive, or a function of the call. */
  slowDb?: number | ((q: DbQuery) => number);
  /** Open the Shifts and Schedule cards (default true). */
  cardsOpen?: boolean;
}
/** What the database route knows about one window. */
export interface WindowState { offline: boolean; inflight: number }
export type OpenApp = (options?: AppOptions) => Promise<CareHours>;

const test = base.extend<{ db: FakeDb; openApp: OpenApp }>({
  db: async ({}, use) => { await use(new FakeDb({ now: NOW })); },

  openApp: async ({ browser, db }: { browser: Browser; db: FakeDb }, use, testInfo) => {
    const windows: BrowserContext[] = [];
    const pages: Page[] = [];
    const errors: string[] = [];
    // Like Supabase Realtime: after a message is sent or read, tell every open window.
    db.onChange = table => {
      if (table !== "messages") return;
      for (const p of pages) p.evaluate(() => window.__fakeRealtime && window.__fakeRealtime()).catch(() => {});
    };
    async function openApp({ sync = true, serviceWorkers = "block", slowDb = 0, cardsOpen = true }: AppOptions = {}): Promise<CareHours> {
      const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = testInfo.project.use;
      const context = await browser.newContext({
        baseURL: "http://localhost:4173", timezoneId: "America/New_York", acceptDownloads: true, serviceWorkers,
        viewport, userAgent, deviceScaleFactor, isMobile, hasTouch,
      });
      await context.clock.setFixedTime(NOW);
      // The Shifts and Schedule cards start collapsed in the app. Most tests want to see the lists,
      // so open them unless a test asks for the real first-visit state (cardsOpen: false).
      if (cardsOpen) await context.addInitScript(() => {
        try {
          for (const k of ["care-hours-list-open", "care-hours-sched-open"]) if (localStorage.getItem(k) === null) localStorage.setItem(k, "1");
        } catch (e) {}
      });
      const state: WindowState = { offline: false, inflight: 0 };
      // Never reach the real Supabase project, whatever config.js says.
      await context.route(/supabase\.co/, r => r.abort());
      await context.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: sync ? SYNC_ON : SYNC_OFF }));
      await context.route("https://cdn.jsdelivr.net/npm/@supabase/**", r => r.fulfill({ contentType: "text/javascript", body: FAKE_CLIENT }));
      await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
      // The PDF library, from the copy installed with the tests (the same files the CDN serves).
      await context.route("https://cdn.jsdelivr.net/npm/jspdf@*/**", r => r.fulfill({ contentType: "text/javascript", body: PDF_LIB }));
      await context.route("https://cdn.jsdelivr.net/npm/jspdf-autotable@*/**", r => r.fulfill({ contentType: "text/javascript", body: PDF_TABLE }));
      await context.route("https://fake-supabase.test/q", async r => {
        if (state.offline) return r.abort("internetdisconnected");
        state.inflight++;
        try {
          const q = JSON.parse(r.request().postData() ?? "{}") as DbQuery;
          const res = db.handle(q);   // the database answers right away...
          const wait = typeof slowDb === "function" ? slowDb(q) : slowDb;
          if (wait) await new Promise(ok => setTimeout(ok, wait));   // ...and the answer is slow to arrive
          await r.fulfill({ contentType: "application/json", body: JSON.stringify(res) });
        } finally { state.inflight--; }
      });
      const page = await context.newPage();
      page.on("pageerror", e => errors.push(String(e)));
      pages.push(page);
      await page.goto("/");
      const app = new CareHours(page, state);
      windows.push(context);
      return app;
    }
    await use(openApp);
    for (const c of windows) await c.close();
    expect(errors, "the app should not throw errors").toEqual([]);
  },
});

/** A client's details on the new-patient form. */
export interface ClientInput { name?: string; rel?: string; address?: string; phone?: string; email?: string }
/** The new-patient form. client: the client's details (payer is the older name for it). */
export interface PatientInput {
  name: string; dob?: string; address?: string; email?: string; phone?: string; notes?: string;
  /** "The patient is the client" */
  same?: boolean;
  client?: ClientInput; payer?: ClientInput;
}
/** A missed shift: date "YYYY-MM-DD", start and end "HH:MM". */
export interface ShiftInput { date: string; start: string; end: string; patient?: string; note?: string }
/** A schedule entry. days: weekday numbers (see DAYS); from and until "YYYY-MM-DD"; start and end "HH:MM". */
export interface ScheduleInput {
  patient?: string; days?: number[]; from?: string; until?: string; allDay?: boolean; start?: string; end?: string; note?: string;
}
export type ScheduleKind = "weekly" | "once" | "off";
export type ShowWhat = "both" | "worked" | "schedule";

// Actions and lookups on one Care Hours window, so tests read like the steps a person takes.
export class CareHours {
  readonly page: Page;
  readonly state: WindowState;
  constructor(page: Page, state: WindowState) { this.page = page; this.state = state; }
  $(sel: string): Locator { return this.page.locator(sel); }

  // ---------- signing in and syncing ----------
  async signIn(email: string, code = "123456") {
    await this.$("#siEmail").fill(email);
    await this.$("#emailForm button").click();
    await this.$("#siCode").fill(code);
    await this.$("#codeForm button").click();
    if (code === "123456") await expect(this.$("#account")).toContainText("Signed in as");
  }
  async setName(name: string) {
    await this.$("#dispName").fill(name);
    await this.$("#nameForm button").click();
    await expect(this.$("#nameForm")).toContainText("Saved.");
  }
  // Wait until the app has stopped talking to the database (no calls for a moment).
  async settle() {
    let quiet = 0;
    for (let i = 0; i < 200 && quiet < 3; i++) {
      await this.page.waitForTimeout(150);
      quiet = this.state.inflight === 0 ? quiet + 1 : 0;
    }
  }
  async waitSynced() { await expect(this.$("#syncState")).toContainText("All shifts saved online"); }
  async goOffline() { this.state.offline = true; }
  async goOnline() { this.state.offline = false; await this.page.evaluate(() => window.dispatchEvent(new Event("online"))); }
  async reload() { await this.page.reload(); }

  // ---------- tabs and week ----------
  async tab(name: string) { await this.page.getByRole("tab", { name }).click(); }
  // The Care Hours tab, showing "worked" (shifts worked), "schedule", or "both" (as it starts).
  async show(what: ShowWhat = "both") {
    if ((await this.$("#tabMine").getAttribute("aria-selected")) !== "true" || await this.$("#msgs").isVisible()) await this.$("#tabMine").click();
    const w = this.$("#showShifts"), s = this.$("#showSched");
    // Turn on what's wanted first: the last box that's on can't be turned off.
    if (what !== "schedule") await w.check(); if (what !== "worked") await s.check();
    if (what === "schedule") await w.uncheck(); if (what === "worked") await s.uncheck();
  }
  weekTotal() { return this.$("#weekTotal"); }
  shiftRows() { return this.$("#list .shift"); }

  // ---------- logging shifts ----------
  async clockIn(patient?: string) {
    await this.toShifts();
    if (patient !== undefined) await this.$("#personIn").selectOption(await this.ensurePatient(patient));
    await this.$("#clockBtn").click();
  }
  async clockOut() { await this.$("#clockBtn").click(); }
  // Shifts are added on the Shifts tab.
  async toShifts() { if (await this.$("#addBtn").isHidden()) await this.show(await this.$("#showSched").isChecked() ? "both" : "worked"); }
  async addShift({ date, start, end, patient, note = "" }: ShiftInput) {
    const name = await this.ensurePatient(patient ?? "");
    await this.toShifts();
    await this.$("#addBtn").click();
    await this.$("#fDate").fill(date);
    await this.$("#fStart").fill(start);
    await this.$("#fEnd").fill(end);
    await this.$("#fPerson").selectOption(name);
    await this.$("#fNote").fill(note);
    await this.$("#shiftForm button[type=submit]").click();
  }

  // ---------- sharing ----------
  async share(patient: string, email: string) {
    await this.$("#sharePerson").selectOption(await this.ensurePatient(patient));
    await this.$("#shareEmail").fill(email);
    await this.$("#shareForm button[type=submit]").click();
    // Wait for the app's answer, so the share is saved before the next step (or the error is showing).
    await expect(this.$("#shareForm .ok-msg, #shareForm .err").filter({ hasText: /\S/ })).toHaveCount(1);
  }

  // ---------- patients ----------
  // Patients are picked from the patient list. Adds the patient through the Patients card if they aren't
  // on the list yet, and returns the name as the list spells it ("mom" picks an existing "Mom").
  async ensurePatient(name: string): Promise<string> {
    if (!name) return "";
    const have = await this.page.evaluate(n => patientList().find(p => samePerson(p) === samePerson(n)) || null, name);
    if (have) return have;
    await this.addPatient({ name });
    return name.replace(/\s+/g, " ").trim();
  }
  // The Patients tab (Caregivers, for payers), then one patient's card (if it's closed).
  async openPatients() {
    // The tab also stays selected while a conversation is open; tapping it goes back to the cards.
    if ((await this.$("#tabPeople").getAttribute("aria-selected")) !== "true" || await this.$("#msgs").isVisible()) await this.$("#tabPeople").click();
    await expect(this.$("#patientsBody")).toBeVisible();
  }
  // Payers see their caregivers first: open the caregiver (or the one caring for that patient), then the card.
  async openCard(name: string, caregiver?: string) {
    await this.openPatients();
    // Wait for the cards: right after a reload, a payer's list of caregivers can still be loading.
    await expect(this.$(".pcard").filter({ hasText: name }).first()).toBeVisible();
    if (await this.$(".cgcard").count()) {
      const cg = this.$(".cgcard").filter({ hasText: caregiver || name }).first().locator(":scope > .prow");
      if ((await cg.getAttribute("aria-expanded")) !== "true") await cg.click();
    }
    const b = this.$(".pcard:not(.cgcard)").filter({ hasText: name }).first().locator(".prow");
    if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
    await expect(this.$("#pcDetails")).toBeVisible();
  }
  // Adds a patient on the Patients tab, then goes back to the tab you were on.
  // client: { name, rel, address, phone, email } (payer is the older name for it).
  async addPatient({ name, dob, address, email, phone, notes, same, client, payer }: PatientInput) {
    const c: ClientInput = client || payer || {};
    const was = await this.$("[role=tab][aria-selected=true]").getAttribute("id");
    await this.openPatients();
    await this.$("#addPatient").click();
    if (same) await this.$("#pcSame").check();
    if (c.name) await this.$("#pcClientName").fill(c.name);
    if (c.rel) await this.$("#pcClientRel").fill(c.rel);
    if (c.address) await this.$("#pcClientAddress").fill(c.address);
    if (c.phone) await this.$("#pcClientPhone").fill(c.phone);
    if (c.email) await this.$("#pcClientEmail").fill(c.email);
    await this.$("#pcName").fill(name);
    if (dob) await this.$("#pcDob").fill(dob);
    if (address) await this.$("#pcAddress").fill(address);
    if (phone) await this.$("#pcPhone").fill(phone);
    if (email) await this.$("#pcEmail").fill(email);
    if (notes) await this.$("#pcNotes").fill(notes);
    await this.$("#pcSave").click();
    await expect(this.$("#pcForm")).toHaveCount(0, { timeout: 5000 }).catch(() => {});   // a check may keep the form open
    if (was && was !== "tabPeople" && (await this.$("#pcForm").count()) === 0) await this.$("#" + was).click();
  }

  // ---------- schedule ----------
  async addToSchedule(kind: ScheduleKind, f: ScheduleInput) {
    const name = f.patient !== undefined ? await this.ensurePatient(f.patient) : undefined;
    if (await this.$("#plan").isHidden()) await this.show(await this.$("#showShifts").isChecked() ? "both" : "schedule");
    await this.$(`[data-new=${kind}]`).click();
    if (name !== undefined) await this.$("#pPerson").selectOption(name);
    for (const d of f.days || []) await this.$(`#pDay${d}`).check();
    if (f.from) await this.$("#pFrom").fill(f.from);
    if (f.until) await this.$("#pUntil").fill(f.until);
    if (f.allDay === false) await this.$("#pAllDay").uncheck();
    if (f.start) await this.$("#pStart").fill(f.start);
    if (f.end) await this.$("#pEnd").fill(f.end);
    if (f.note) await this.$("#pNote").fill(f.note);
    await this.$("#planFormEl button[type=submit]").click();
  }

  // ---------- downloads ----------
  // "Download", then CSV or PDF.
  async downloadCsv() {
    await this.$("#csvBtn").click();
    const [dl] = await Promise.all([this.page.waitForEvent("download"), this.$("#dlCsv").click()]);
    const file = await dl.path();
    return { name: dl.suggestedFilename(), text: fs.readFileSync(file, "utf8") };
  }
  async downloadPdf() {
    await this.$("#csvBtn").click();
    const [dl] = await Promise.all([this.page.waitForEvent("download"), this.$("#dlPdf").click()]);
    const file = await dl.path();
    return { name: dl.suggestedFilename(), bytes: fs.readFileSync(file) };
  }
}

// Weekday numbers used by the schedule form: 0 = Sunday ... 6 = Saturday.
const DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 } as const;

export { test, expect, NOW, DAYS };
