// What's on screen: the tab, the period, the patient filter, and the choices remembered on this device.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { getLS, setLS, LS } from "./lib/storage.js";
import { maxAhead } from "./lib/period.js";
import { samePerson } from "./lib/util.js";

const UiCtx = createContext(null);
export const useUi = () => useContext(UiCtx);

export function UiProvider({ children }) {
  const [view, setView] = useState("mine");              // "mine" (Care Hours tab) | "people" (Patients tab)
  const [myPatient, setMyPatient] = useState("all");     // "all", or a patient (samePerson form)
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
    view, myPatient, rangeMode, offset, showShifts: show.shifts, showSched: show.sched, selDay, listOpen, schedOpen, draftPerson,
    setView: v => { setView(v); setOffset(0); setSelDay(null); },
    setMyPatient, setOffset, setSelDay, setDraftPerson,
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
  }), [view, myPatient, rangeMode, offset, show, selDay, listOpen, schedOpen, draftPerson]);

  return <UiCtx.Provider value={value}>{children}</UiCtx.Provider>;
}
