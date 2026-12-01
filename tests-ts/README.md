# Care Hours tests (TypeScript)

The same automated tests as [`../tests`](../tests/README.md), written in TypeScript. They open Care Hours in a real browser and use it the way a caregiver or a payer would. Both copies run on GitHub for every pull request.

**What's different from `../tests`:**
- Every test and helper is a `.ts` file with types: the helpers (`support/fixtures.ts`), the fake database (`support/fake-db.ts`), and the app's own data and functions that tests read inside the page (`support/app-globals.d.ts`). `npm run typecheck` checks them all without running anything.
- Files use `import` and `export` (`"type": "module"` in `package.json`). Playwright and Node run the `.ts` files directly, so there's no build step.
- `support/supabase-fake-client.js` stays JavaScript: it's loaded into the browser page as a plain script.

**Keeping the two copies in step:** a change to a test, a helper, or the fake database in `../tests` needs the same change here, and the other way round. GitHub runs both, so if one copy falls behind the app, its tests go red.

**Your real data is never touched.** The tests replace Supabase with a fake database in memory that follows the same access rules as `setup.sql`, and they block any request to your real Supabase project. Each test starts with an empty database.

**The date is frozen** at Wednesday, Nov 4, 2026, 8:00 PM New York time, so "this week" is always Mon Nov 2 to Sun Nov 8, whatever day you run them.

## One-time setup (Windows)

1. Install **Node.js** (the LTS version) from [nodejs.org](https://nodejs.org). Accept the defaults.
2. Open a terminal in this folder. In VS Code: **File → Open Folder** → `care-hours`, then **Terminal → New Terminal**, and type `cd tests-ts`. Node.js 22.6 or newer is needed (the small web server is a `.ts` file Node runs directly).
3. Install Playwright and its browsers:
   ```
   npm install
   npx playwright install chromium webkit
   ```

## Running the tests

| Command | What it does |
| --- | --- |
| `npm test` | All tests in Chrome's engine, at a phone-sized window |
| `npm run test:iphone` | All tests in Safari's engine with an iPhone screen |
| `npm run test:android` | All tests in Chrome's engine as on an Android phone (a Pixel 7's screen, touch and zoom) |
| `npm run test:all` | All three |
| `npm run typecheck` | Checks the types in every test and helper, without running them |
| `npm run test:ui` | Opens Playwright's test window, where you can run one test and watch each step |
| `npm run report` | Opens the report from the last run, with screenshots and traces of anything that failed |

To run one file or one test: `npx playwright test specs/schedule.spec.ts`, or `npx playwright test -g "time off wins"`.

## On GitHub

The **Tests** workflow (`.github/workflows/tests.yml`) type-checks these tests, then runs them, and the JavaScript copy, three ways on GitHub's computers: Chrome at a phone-sized window, Safari's engine on an iPhone, and Chrome on an Android phone (Pixel 7), for every pull request and every change to `main`. Each pull request shows a green check or a red cross for each. To run it by hand, open the repository's **Actions** tab, pick **Tests**, and click **Run workflow**. Each run keeps its report, with screenshots of anything that failed, under **Artifacts** for 14 days.

## What's covered

| File | What it checks |
| --- | --- |
| `specs/shifts.spec.ts` | Clocking in and out, required patient, overnight and missed shifts, edit/delete, CSV, old saved data |
| `specs/sync.spec.ts` | Emailed-code sign-in, uploading, two devices, deletes reaching every device, offline changes, sign out |
| `specs/sharing.spec.ts` | Sharing a patient, the payer's Shifts and Schedule tabs, the caregiver picker, removing a share, payers can't edit, display names kept during sign-in |
| `specs/schedule.spec.ts` | Repeating and one-time shifts, time off, Skip this day, clock in from the schedule, sync, what payers see |
| `specs/patient-filter.spec.ts` | The caregiver's Show (patient) picker on Shifts and Schedule |
| `specs/colors-and-details.spec.ts` | Patient and caregiver colors, the hours box (Worked and Scheduled lines), tapping a day for its details |
| `specs/layout.spec.ts` | Shifts and Schedule cards collapsed by default, Week / 2 weeks / Month, page order, the update notice |
| `specs/messages.spec.ts` | Messages both ways, live updates and unread counts, unsent messages, who can message whom, the database keeping messages private, the Text button |
| `specs/hold-weeks.spec.ts` | Holding each week: each patient's weeks listed and shared on their own, oldest first (empty weeks too); payers can't see a week until it's shared; sharing can't be undone (also in the database); turning it off and on; older databases |
| `specs/patients.spec.ts` | The Patients tab: Client Details and Patient Details, age, "the patient is the client", checks, removing; picking patients from the list and + New patient; cards saved before clients were records; syncing; clients and payers viewing and editing; the payer's Caregivers tab; clients linked by email and phone, not added twice; requests to be added to an existing patient (approve, decline, cancel); several caregivers on one card; sharing with the client automatically; what the database allows; older databases |
| `specs/offline.spec.ts` | The app opens and works with no connection |
| `unit/schedule-math.spec.ts` | The schedule math on its own, including the night the clocks fall back |

## How it fits together

| File | What it is |
| --- | --- |
| `playwright.config.ts` | Settings: browsers, time zone, and the small web server below |
| `serve.ts` | Serves the app folder at http://localhost:4173 while the tests run |
| `tsconfig.json` | TypeScript settings for `npm run typecheck` (strict) |
| `support/app-globals.d.ts` | The app's own data (`shifts`, `sched`, `pcards`, `pclients`) and functions that tests call inside the page, with their shapes |
| `support/fixtures.ts` | `openApp()` opens the app like a separate phone, plus helpers such as `signIn`, `addShift`, `share`, `addToSchedule`, `addPatient`. Patients are picked from the patient list, so `addShift` and the others add the patient first if needed. Options: `sync: false` (no online account), `slowDb` (a slow connection), `cardsOpen: false` (the Shifts and Schedule cards start collapsed, as on a first visit; most tests open them) |
| `support/fake-db.ts` | The fake database and its access rules, with types for each request (`DbQuery`) and answer (`DbResult`) |
| `support/supabase-fake-client.js` | Loaded into the app instead of the real Supabase library. Sign-in code `123456` always works |

**When you change the app:** if a test fails, the report shows a screenshot and a step-by-step trace. Either the app has a bug, or the app changed on purpose and the test needs updating to match.

**When you change `setup.sql`:** make the same rule change in `support/fake-db.ts` (and `../tests/support/fake-db.js`), so the tests keep matching the real database.
