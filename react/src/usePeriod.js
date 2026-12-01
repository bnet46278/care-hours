// The shifts and schedule for the period on screen: your own, following the patient filter, or (payer screens)
// what's shared with you, following the caregiver filter.
import { useData, liveSched, mine } from "./store.jsx";
import { useUi } from "./ui.jsx";
import { useOnline } from "./online.jsx";
import { occurrences } from "./lib/schedule.js";
import { viewRange } from "./lib/period.js";

export function usePeriod() {
  const { data } = useData();
  const ui = useUi();
  const on = useOnline();
  const R = viewRange(ui.rangeMode, ui.offset);
  const cg = x => ui.sharedCaregiver === "all" || x.owner === ui.sharedCaregiver;
  const shifts = ui.readOnly ? on.sharedAll.filter(cg) : mine(data).filter(ui.forMyPatient);   // every shift the filter shows
  const sched = ui.readOnly ? on.sharedSched.filter(cg) : liveSched(data).filter(ui.forMyPatient).map(e => ({ ...e, owner: "me" }));
  const occ = occurrences(sched, R.s, R.e);
  const inRange = shifts.filter(s => s.start >= R.s && s.start < R.e);
  return { R, shifts, sched, occ, inRange };
}
