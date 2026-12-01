# Care Hours (React)

A React version of Care Hours, built with [Vite](https://vite.dev). It uses the same look (`src/styles.css` is a copy of `../styles.css`), the same on-device storage keys and the same online database as the classic app. Opened from the same site, both versions see the same shifts, schedule and patients, and share a sign-in.

## What's in it

- **Care Hours tab**: the clock (clock in and out, notes, "Scheduled today" shortcuts), the chart (Week, 2 weeks or Month; Worked and Schedule boxes; tap a day for details), hours by patient, the **Schedule** (repeating shifts, one-time shifts, time off, Mark worked, Skip this day) and the **Worked** list (add a missed shift, edit, delete, download as CSV or PDF).
- **Patients tab**: a card for each patient with Patient Details and Client Details. Renaming a patient renames their shifts and schedule too. **+ New patient** next to any patient picker adds one right there. Signed in, each card also has its **Caregivers** (add, remove, leave) and **Messages** with the people who see that patient, and requests to be added to a patient show at the top.
- **Sync & sharing**: sign in with an emailed code; shifts, the schedule, patients and clients sync with the online database; share a patient with a payer; hold each week until you share it.
- **Payer screens** (someone who picked Client, or who only has hours shared with them): Care Hours shows what caregivers share, by caregiver (and by patient), view only; the **Caregivers** tab lists each caregiver with their details, messages and patients' cards.
- **Your account** (the Account Card): name, address, phone, and caregiver or client.
- **Works offline**: the build writes a service worker (`sw.js`) listing every built file.

The settings for the online database are in `src/config.js` (the same public values as `../config.js`).

## Running it

```
cd react
npm install
npm run dev
```

Then open the address it prints (http://localhost:5173). `npm run build` makes the finished site in `react/dist/`.

## Files

| File | What it is |
| --- | --- |
| `src/main.jsx` | Starts the app |
| `src/App.jsx` | The header, the patient (or caregiver) filter, the tabs and the cards |
| `src/store.jsx` | Shifts, schedule, patient cards and clients; every change is saved on the device |
| `src/online.jsx` | Everything online: sign-in, sync, sharing, shared hours, cards shared between people, requests and messages |
| `src/ui.jsx` | What's on screen: the tab, the period, the filters, and choices remembered on the device |
| `src/look.jsx` | Names and colors: by patient for caregivers, by caregiver (and patient) for payers |
| `src/usePeriod.js` | The shifts and schedule for the period on screen |
| `src/config.js` | The online database's address and public key |
| `src/sw-template.js` | The service worker; `vite.config.js` fills in its file list and version |
| `src/lib/` | Plain helpers with no screen code: dates (`util.js`), schedule math (`schedule.js`), periods (`period.js`), storage (`storage.js`), database rows (`rows.js`) |
| `src/components/` | One file per card: `Clock`, `WeekCard`, `HeldNote`, `HoursBox`, `PlanCard`, `WorkedCard`, `PatientsCard`, `Messages`, `SyncCard`, `AccountCard`, and the patient `PatientForm` and `PatientSelect` |
