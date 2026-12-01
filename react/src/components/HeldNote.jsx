// A line on the chart about what payers can't see yet (caregivers who hold each week), or what caregivers
// haven't shared yet (payers).
import { useUi } from "../ui.jsx";
import { useOnline } from "../online.jsx";
import { useLook } from "../look.jsx";
import { addDays, dayFmt, samePerson } from "../lib/util.js";

const lastDayBefore = d => dayFmt.format(addDays(d, -1));
const later = (a, b) => (!a ? b : !b ? a : a > b ? a : b);

export default function HeldNote({ R }) {
  const ui = useUi();
  const on = useOnline();
  const look = useLook();
  let text = "";
  if (ui.view === "mine" && on.signedIn && on.profile.hold_weeks && on.shares.length) {
    // The patients on screen (one, if a patient is picked) and how far each is shared.
    const pats = [...new Set(on.shares.map(x => samePerson(x.person)))].filter(p => ui.myPatient === "all" || p === ui.myPatient);
    const thrus = pats.map(p => on.patientThrough(p) || new Date(0));
    const held = thrus.filter(t => R.end > t);
    if (held.length) text = thrus.every(t => R.start >= t)
      ? "Not shared yet. Payers can't see these shifts until you share them in Sync & sharing."
      : thrus.every(t => +t === +thrus[0])
        ? `Payers can see your shifts through ${lastDayBefore(thrus[0])}. Share the rest in Sync & sharing when you're ready.`
        : "Some of these shifts aren't shared yet. Share them in Sync & sharing when you're ready.";
  } else if (ui.view === "all") {
    const ids = look.sharedCaregivers.filter(id => ui.sharedCaregiver === "all" || id === ui.sharedCaregiver);
    // For each caregiver, the patient they've shared the least of.
    const thruOf = id => {
      const base = on.caregiverNames[id] && on.caregiverNames[id].sharedThrough;
      if (!base) return null;
      const ts = on.sharedPairs.filter(r => r.owner === id).map(r => later(base, (on.cgWeeks[id] || {})[samePerson(r.person)] || null));
      return ts.length ? new Date(Math.min(...ts.map(Number))) : base;
    };
    text = ids.map(id => ({ id, t: thruOf(id) })).filter(x => x.t && R.end > x.t)
      .map(({ id, t }) => t > new Date(0) ? `${look.cgName(id)} has shared shifts through ${lastDayBefore(t)}. Later shifts appear when they share them.`
        : `${look.cgName(id)} hasn't shared any shifts yet.`).join(" ");
  }
  return text ? <p className="hint held">{text}</p> : null;
}
