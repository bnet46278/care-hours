// What's on screen: the tab, the period, the patient (or caregiver) filter, and the choices remembered on this device.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { getLS, setLS, LS } from "./lib/storage.js";
import { maxAhead } from "./lib/period.js";
import { samePerson } from "./lib/util.js";

const UiCtx = createContext(null);
export const useUi = () => useContext(UiCtx);

// Views:
//   "mine"    the Care Hours tab for caregivers: your clock, shifts and schedule
//   "all"     the Care Hours tab for payers: what caregivers share with you
//   "shared"  the Caregivers tab for a caregiver who also has hours shared with them
//   "people"  the Patients tab (caregivers)    "ppeople" the Caregivers tab (payers)
//   "msgs"    a conversation, opened from a card
export function UiProvider({ children }) {
  const [view, setViewRaw] = useState("mine");
  const [myPatient, setMyPatient] = useState("all");     // "all", or a patient (samePerson form)
  const [sharedCaregiver, setSharedCaregiver] = useState("all");   // payers: "all", or a caregiver's id
  const [chatWith, setChatWith] = useState(null);       // id of the person whose conversation is open
  const [rangeMode, setRangeModeRaw] = useState(() => ["week", "2weeks", "month"].includes(getLS(LS.range)) ? getLS(LS.range) : "week");
  const [offset, setOffset] = useState(0);              // 0 = the current period
  const [show, setShowRaw] = useState(() => ({ shifts: getLS(LS.show) !== "sched", sched: getLS(LS.show) !== "shifts" }));
  const [selDay, setSelDay] = useState(null);           // day opened from the chart ("YYYY-MM-DD")
  const [listOpen, setListOpen] = useState(() => getLS(LS.listOpen) === "1");
  const [schedOpen, setSchedOpen] = useState(() => getLS(LS.schedOpen) === "1");
  const [draftPerson, setDraftPerson] = useState("");

  useEffect(() => setLS(LS.listOpen, listOpen ? "1" : "0"), [listOpen]);
  useEffect(() => setLS(LS.schedOpen, schedOpen ? "1" : "0"), [schedOpen]);

  const value = useMemo(() => ({
    view, myPatient, sharedCaregiver, chatWith, rangeMode, offset, showShifts: show.shifts, showSched: show.sched, selDay, listOpen, schedOpen, draftPerson,
    // Payer screens: view only.
    readOnly: view === "all" || view === "shared" || view === "ppeople",
    setView: v => { setViewRaw(v); setOffset(0); setSelDay(null); },
    // Only changes the view (keeps the period), for following who's signed in.
    fitView: v => setViewRaw(v),
    setMyPatient, setSharedCaregiver, setChatWith, setOffset, setSelDay, setDraftPerson,
    toggleList: () => setListOpen(o => !o),
    toggleSched: () => setSchedOpen(o => !o),
    setRangeMode: m => { setRangeModeRaw(m); setLS(LS.range, m); setOffset(0); setSelDay(null); },
    // Worked and Schedule boxes: at least one stays on.
    setShow: (which, on) => setShowRaw(s => {
      const next = { ...s, [which]: on };
      if (!next.shifts && !next.sched) return s;
      setLS(LS.show, next.shifts && next.sched ? "both" : next.shifts ? "shifts" : "sched");
      // The future has only scheduled hours: come back to this period when the schedule is hidden.
      setOffset(o => (!next.sched && o > maxAhead(rangeMode, false) ? 0 : o));
      setSelDay(null);
      return next;
    }),
    // The patient filter. Time off isn't for one patient, so it always shows.
    forMyPatient: x => myPatient === "all" || x.kind === "off" || samePerson(x.person) === myPatient,
  }), [view, myPatient, sharedCaregiver, chatWith, rangeMode, offset, show, selDay, listOpen, schedOpen, draftPerson]);

  return <UiCtx.Provider value={value}>{children}</UiCtx.Provider>;
}
