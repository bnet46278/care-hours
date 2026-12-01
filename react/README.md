# Care Hours (React)

A React version of Care Hours, built with [Vite](https://vite.dev). It uses the same look (`src/styles.css` is a copy of `../styles.css`) and the same on-device storage keys as the classic app. Opened from the same site, both versions see the same shifts, schedule and patients.

## What's in it

- **Care Hours tab**: the clock (clock in and out, notes, "Scheduled today" shortcuts), the chart (Week, 2 weeks or Month; Worked and Schedule boxes; tap a day for details), hours by patient, the **Schedule** (repeating shifts, one-time shifts, time off, Mark worked, Skip this day) and the **Worked** list (add a missed shift, edit, delete, download as CSV or PDF).
- **Patients tab**: a card for each patient with Patient Details and Client Details. Renaming a patient renames their shifts and schedule too. **+ New patient** next to any patient picker adds one right there.

Not here yet (still only in the classic app): sign-in, online sync, sharing with payers, the payer screens, messages, the Account Card, and working offline (the service worker).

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
| `src/App.jsx` | The header, the patient filter, the tabs and the cards |
| `src/store.jsx` | Shifts, schedule, patient cards and clients; every change is saved on the device |
| `src/ui.jsx` | What's on screen: the tab, the period, the filter, and choices remembered on the device |
| `src/usePeriod.js` | The shifts and schedule for the period on screen |
| `src/lib/` | Plain helpers with no screen code: dates (`util.js`), schedule math (`schedule.js`), periods (`period.js`), storage (`storage.js`) |
| `src/components/` | One file per card: `Clock`, `WeekCard`, `HoursBox`, `PlanCard`, `WorkedCard`, `PatientsCard`, and the patient `PatientForm` and `PatientSelect` |
