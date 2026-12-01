# Care Hours

A simple time clock and schedule for caregivers. Clock in and out, add missed shifts, plan repeating shifts and time off, see scheduled vs worked hours, and download a timesheet (CSV).

**Open the app:** https://bnet46278.github.io/care-hours/ (React version: https://bnet46278.github.io/care-hours/react/; code: https://github.com/bnet46278/care-hours)

It works two ways:

- **On this device only (default).** No sign-in. Shifts are saved in the phone's browser, and nobody else can see them.
- **With online sync (optional).** Sign in with an emailed code to back up shifts, use them on more than one device, and share a patient's shifts, read-only, with whoever pays for that patient's care.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page layout. Loads everything else |
| `styles.css` | Colors, fonts and spacing, with a dark theme |
| `js/util.js` | Small helpers: dates, times, formatting |
| `js/state.js` | What the app knows right now: shifts, schedule, who's signed in, which screen is showing |
| `js/schedule.js` | Schedule math: turns repeating shifts and time off into real hours (no screen code) |
| `js/storage.js` | Saving on the device and syncing with the online database |
| `js/sharing.js` | Signing in, sharing patients, loading what's shared with you |
| `js/messages.js` | Messages (opened from the patient and caregiver cards) and the Text button |
| `js/patients.js` | The Patients tab (Caregivers, for payers) and the patient pickers |
| `js/account.js` | The Account Card: your details, Caregiver or Client, and Sign out |
| `supabase/functions/notify/index.ts` | The Edge Function that emails clients: invitations to set up a client account, and requests to approve a caregiver (see step 5) |
| `js/shifts-view.js` | The Shifts screen: clock, week summary, shift list, CSV |
| `js/schedule-view.js` | The Schedule screen and the schedule payers see |
| `js/app.js` | Tabs, drawing the page, and starting the app (loaded last) |
| `config.js` | Your Supabase project settings. Empty means online sync is off |
| `setup.sql` | Creates the database tables and the access rules |
| `sw.js` | Lets the app open without internet. List any new file in `FILES`. `VERSION` goes up by itself (see below) |
| `.github/workflows/bump-version.yml` | Raises `VERSION` in `sw.js` by one each time app files reach the main branch, such as when a pull request is merged. Changes to only tests, the READMEs or `setup.sql` don't raise it |
| `.github/workflows/pages.yml` | Publishes the site on GitHub Pages: the classic app as it is, and the React version built into `react/`. Runs on each change to main and after the version is raised. Needs **Settings → Pages → Source: GitHub Actions** |
| `manifest.json`, `*.png` | The home-screen name and icon |
| `tests/` | Automated Playwright tests. See `tests/README.md` |
| `tests-ts/` | The same tests in TypeScript. See `tests-ts/README.md` |
| `react/` | A React version of the app, with sign-in, sync, sharing and the payer screens. Published, built, at `/react/` on the site. See `react/README.md` |

The scripts are plain browser scripts with no build step. They share one set of names, so the order they're listed in `index.html` matters: helpers first, `app.js` last.

## Turning on online sync (one time, about 20 minutes)

### 1. Create the database
1. Sign up at [supabase.com](https://supabase.com) (free) and click **New project**. Pick a region near you and save the database password somewhere safe. The app never needs it.
2. When the project is ready, open **SQL Editor**, click **New query**, paste in everything from `setup.sql`, and click **Run**. You should see "Success. No rows returned."

### 2. Set up sign-in emails
1. Go to **Authentication → URL Configuration** and set **Site URL** to your GitHub Pages address: `https://bnet46278.github.io/care-hours/`.
2. Go to **Authentication → Emails → Templates** (or Email Templates). In both the **Magic Link** and **Confirm signup** templates, add this line so the email includes the code people type into the app:
   `<p>Your Care Hours code is: <strong>{{ .Token }}</strong></p>`
3. **Before anyone else can sign in**, connect your own email service under **Authentication → Emails → SMTP Settings**. Supabase's built-in email only sends to members of your Supabase team, and only about 2 an hour, so it's fine for testing with your own email and nothing more. Free options include Brevo, or Gmail with an app password.

### 3. Connect the app
1. Go to **Project Settings → API Keys** (or **API**). Copy the **Project URL** and the **anon public** or **publishable** key.
2. Paste them into `config.js`. Both are meant to be public and are safe on GitHub. **Never** use the `service_role` or secret key.
3. In `sw.js`, bump `VERSION` (for example `care-hours-v3`), then commit and push.

### 4. Try it
1. Open your site, scroll to **Back up, sync and share**, and sign in with your email.
2. Under **Share a patient**, enter the patient's name and the payer's email.
3. They open the same site and sign in with that email. Their **Care Hours** tab shows only that patient's shifts, and the **Caregivers** tab lets them pick a caregiver. They can't change anything.

### 5. Emails to clients (one time, about 15 minutes)
When a caregiver adds a patient, the client (or the patient, if they're their own client) gets an email inviting them to set up a client account. When a caregiver adds a patient who's already in Care Hours, that patient's client gets an email asking them to approve it. These emails come from a small Supabase Edge Function called `notify` (`supabase/functions/notify/index.ts`). Until you set it up, everything else still works: the client sees the shifts and the request when they sign in, and the caregiver is told the email couldn't be sent.
1. In Supabase, open **Edge Functions → Deploy a new function → Via Editor**. Name it exactly `notify`, replace the sample code with everything in `supabase/functions/notify/index.ts`, and click **Deploy**. (With the Supabase CLI instead: `supabase functions deploy notify`.)
2. Open **Edge Functions → Secrets** and add:
   - `SITE_URL`: your site, `https://bnet46278.github.io/care-hours/`
   - `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: the same email service as in step 2.3 (for Brevo, `smtp-relay.brevo.com`; for Gmail, `smtp.gmail.com` with an app password). `SMTP_FROM` is the sender address.
   - `SMTP_PORT`: `465`. Edge Functions can't use ports 25 or 587.

   Without the SMTP secrets, invitations to new people still go out (Supabase sends those through step 2.3), but the short emails to people who already have an account, and the approval emails, are skipped.
3. Go to **Authentication → Emails → Templates → Invite user**. Change the wording if you like (for example "You've been added as a client in Care Hours"), and add the code line from step 2.2 so they can also sign in by typing the code:
   `<p>Your Care Hours code is: <strong>{{ .Token }}</strong></p>`

## Tabs

- **Care Hours tab** (caregivers): the clock (clock in and out), the chart, the **Schedule** (repeating shifts, one-time shifts, time off) and the **Worked** list (log missed shifts, download a CSV), all on one tab. The **Worked** and **Schedule** boxes on the chart pick what shows; both are on at first, at least one stays on, and the choice is remembered on the device. With both on, each day has two bars: shifts worked (bold patient colors, green border) and scheduled (muted patient colors, gray border). Turning one off also hides its list. Looking ahead past this week needs the schedule on.
- **Care Hours tab** (payers): the same chart and boxes, with every shift and the schedule shared with them, from all caregivers, and a picker at the top for all caregivers or one. Payers can't change anything. With 2 or more caregivers showing, caregivers are color coded (round dots); with 2 or more patients, patients are too (square chips, in colors no caregiver uses). Hours by caregiver is itemized by patient, with a total for each caregiver and an itemized grand total. When one caregiver shows, caring for 2 or more patients, the chart is colored by patient.
- **Messages** (both sides, once a patient is shared): there's no Messages tab. Caregivers see a **Messages** section on each patient's card (Patients tab) with the people who see that patient; payers see one on each caregiver's card (Caregivers tab). **Message** opens the conversation, one per person, wherever it's opened; **‹ Patients** or **‹ Caregivers** goes back to the card. New messages appear right away while the app is open, and the Patients or Caregivers tab shows how many are unread. Messages need a connection; one that can't be sent stays in the box. A payer who hasn't signed in to Care Hours yet is listed but can't get messages until they do.
- **Patients tab** (next to Care Hours): a card for each patient in two parts. **Client Details** is the person who pays: name, relationship to the patient, address, phone and email. **Patient Details**: name, date of birth (the age is worked out), address, phone, email and notes. "The patient is the client" fills Client Details with the patient's own. Patients are always picked from this list (clocking in, adding a shift, the schedule, sharing); **+ New patient** next to any picker adds one right there. Clients and payers can view and edit the cards of their patients, but only a caregiver adds a patient, and only the caregiver who set up a card renames or removes it. Removing a patient keeps their logged shifts.
- **Account Card** (once signed in): your name, address and phone, and the email you sign in with (it can't be changed there). Pick **Caregiver** or **Client**; once saved, it can't be changed. The Account Card is always the last card on the page. Caregivers get the time clock and schedule. Clients get the payer side (Shifts, Schedule and Caregivers, view only) right away, even before anyone shares with them. A client's details become their client record. Clients see and edit their patients' cards on the **Caregivers** tab, inside each caregiver. Caregivers add their patients on the **Patients** tab. The client then gets the caregiver's shifts for that patient and an email inviting them to set up a client account (step 5). Adding a patient who's already in Care Hours (same name, date of birth and phone) doesn't make a second card: that patient's client is asked to approve the caregiver, by email and with a count on their Caregivers tab. Someone a caregiver added as a client, who hasn't picked yet, finds **Client** already picked and their details filled in from the client record. Someone who hasn't picked yet is otherwise treated as a payer when they have shifts shared with them and log none of their own. Sign out is on this card.
- **Payers see a Caregivers tab instead:** in the same place, a payer (a client, or someone who has shifts shared with them and logs none of their own) sees a list of their caregivers. Tapping a caregiver shows their name, phone and email, and the cards of the patients they care for, which the payer can open and edit.
- **Clients are their own records:** a client is found by email and phone together. Adding a client who's already in Care Hours links the patient to that client instead of adding them again, so one client can have several patients (each patient has one client).
- **Several caregivers, one card:** the patient's client, the payer, or any caregiver already on the card adds another caregiver by email (Caregivers, on the card). Added caregivers see and edit the same card and can pick that patient when logging shifts. The caregiver who set up the card, or the payer, can remove an added caregiver; an added caregiver can leave. Payers see the card when any of its caregivers shares the patient with them.
- **A patient who's already in Care Hours:** adding a patient whose name, date of birth and phone all match another caregiver's card doesn't make a second card. Instead the patient's client gets a request (on their Caregivers or Patients tab) and approves or declines it; the caregiver can see the patient and log shifts only after it's approved. The caregiver can cancel a request while it's waiting.
- **The client is shared automatically:** when a caregiver adds a patient, is added to a card, or changes the client's email, the client gets the caregiver's shifts for that patient, as if shared under Sync & sharing.
- **Hold each week** (Sync & sharing, caregivers): payers don't see a week's worked shifts until the caregiver shares it. Weekly sharing lists each patient the caregiver shares, with every week not shared yet (empty weeks too) and its hours. Each patient is shared on their own, oldest week first: only the oldest held week has a **Share** button. Sharing can't be undone. Shifts in a shared week can still be fixed, and payers see the fix. The schedule is never held. Turning the option off shares everything.
- **Text button:** anyone can add a mobile number on their Account Card. The people they share with then get a **Text** button next to Message on the cards and in the conversation, which opens the phone's own Messages app, addressed to them.
- **Time off wins.** A scheduled shift during the caregiver's time off is skipped and doesn't count as scheduled. **Skip this day** on a repeating shift adds time off for just that shift. Payers see time off only as "unavailable".

## Testing

The `tests` folder has automated Playwright tests that use the app like a caregiver and a payer would, against a fake database (never your real one). See `tests/README.md` for setup. Short version: install Node.js, then in the `tests` folder run `npm install`, `npx playwright install chromium webkit`, and `npm test`.

## How the data is stored

- Every change is saved on the device first, then uploaded. If there's no internet, changes wait and upload later.
- Deleted shifts are kept as hidden markers, so the delete reaches every device.
- Every shift has a patient. Sharing is per patient: a payer sees only shifts whose patient name matches what you shared. Capitals and extra spaces don't matter ("Mom" and " mom" match), but spelling does.
- Access rules in the database (row-level security) make sure each person can change only their own shifts, and payers can read only the patients shared with them.
- Free Supabase projects pause after about a week with no use. Opening the dashboard wakes them.
- Patient names already used on shifts, the schedule or shares got a card automatically, so nothing was lost when picking from the list began.
- Held weeks are enforced by the database, not just hidden on screen: payers can't read a held shift even by asking the database directly, and the "shared through" date can only move forward.
- Only the sender and the recipient can read a message. Messages can't be edited or deleted, and only the recipient can mark one read. A mobile number is seen only by the people you share with (or who share with you).
- Notes and messages may contain health details. Supabase's free plan isn't set up for HIPAA, so keep notes general if that matters for your situation.

## Updating the database

If you change `setup.sql` (or pull a new version of it), run the whole file again in the Supabase SQL Editor. It's safe to run more than once.

Version 4 of `setup.sql` adds messages and mobile numbers. Until you run it, the app works as before and the cards show no Messages section.

Version 11 shares each patient's weeks on their own (Hold each week). Weeks you already shared stay shared. Until you run it, holding still works, but tapping **Share** on a patient's week asks for the latest setup.sql.

Version 10 lets a patient's name be changed. The caregiver who set up the card, a caregiver on it, or the patient's client renames the patient for everyone on the card at once: the card, and their shifts, schedule and shares. Until you run it, everything else works, but changing a name asks for the latest setup.sql.

Version 9 adds the Account Card's address and the Caregiver / Client choice. Until you run it, a name and phone still save, but saving an address or picking Caregiver or Client asks for the latest setup.sql.

Version 8 adds Client Details to the patient cards: clients as their own records, and requests to be added to a patient who's already in Care Hours. It turns the payer details already on each card into a client record. Until you run it, cards still sync, but clients aren't shared between caregivers and requests can't be sent.

Version 7 lets several caregivers share one patient card, and stops a patient being added twice. Until you run it, each caregiver keeps their own card and "Add a caregiver" asks for the latest setup.sql.

Version 6 adds patient cards. Until you run it, cards are kept on each device but don't sync, and payers can't see them.


Version 5 adds holding each week. Until you run it, turning on "Hold each week" shows a message asking for the latest setup.sql.

- **Version 3 (schedule):** adds the schedule table. Run the whole file again; nothing existing is changed.
- **Version 2 (per-patient sharing):** shares made with version 1 covered all of a caregiver's hours. Running version 2 removes those shares, so share again by patient.
