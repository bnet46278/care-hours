// The shifts and schedule for the period on screen, following the patient filter.
import { useData, liveSched, mine } from "./store.jsx";
import { useUi } from "./ui.jsx";
import { occurrences } from "./lib/schedule.js";
import { viewRange } from "./lib/period.js";

export function usePeriod() {
  const { data } = useData();
  const ui = useUi();
  const R = viewRange(ui.rangeMode, ui.offset);
  const shifts = mine(data).filter(ui.forMyPatient);                       // every shift the filter shows
  const sched = liveSched(data).filter(ui.forMyPatient).map(e => ({ ...e, owner: "me" }));
  const occ = occurrences(sched, R.s, R.e);
  const inRange = shifts.filter(s => s.start >= R.s && s.start < R.e);
  return { R, shifts, sched, occ, inRange };
}
