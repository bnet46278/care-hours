// How people look on screen: names and colors. Caregiver screens color by patient. Payer screens color by
// caregiver (round dots) when 2 or more caregivers show, and by patient (square chips) when 2 or more patients
// show, so the two never look alike. Same rules as js/state.js in the classic app.
import { pc } from "./store.jsx";
import { useUi } from "./ui.jsx";
import { useOnline } from "./online.jsx";
import { caregiverColorIndex, PALETTE } from "./lib/storage.js";
import { samePerson } from "./lib/util.js";

export const cc = id => { const i = caregiverColorIndex(id); return i < 0 ? "" : ` pc${i}`; };   // caregiver color class

export function useLook() {
  const ui = useUi();
  const on = useOnline();
  const ro = ui.readOnly;
  const cgName = id => (on.caregiverNames[id] && on.caregiverNames[id].name) || "A caregiver";
  const sharedCaregivers = [...new Set(on.sharedPairs.map(r => r.owner))].sort((a, b) => cgName(a).localeCompare(cgName(b)));
  const patientsOf = id => on.sharedPatients.filter(g => g.caregivers.includes(id)).map(g => g.person);
  const shownCaregivers = ui.sharedCaregiver === "all" ? sharedCaregivers : [ui.sharedCaregiver];
  const shownPatients = ui.sharedCaregiver === "all" ? on.sharedPatients : on.sharedPatients.filter(g => g.caregivers.includes(ui.sharedCaregiver));
  const colorCgs = shownCaregivers.length >= 2;
  const colorPats = shownPatients.length >= 2;
  // Borders and the chart follow the caregiver, or the patient when one caregiver shows, caring for 2 or more.
  const byPatient = !colorCgs && colorPats;
  // On the payer side, show each patient's name one way, whoever typed it.
  const patientName = x => {
    if (!ro) return x.person;
    const g = on.sharedPatients.find(g => g.key === samePerson(x.person));
    return g ? g.person : x.person;
  };
  // Payer screens: patients take the colors no caregiver uses, handed out alphabetically.
  const ppc = name => {
    const taken = new Set(sharedCaregivers.map(caregiverColorIndex));
    const free = [...Array(PALETTE).keys()].filter(i => !taken.has(i));
    const i = on.sharedPatients.map(g => g.key).sort().indexOf(samePerson(name));
    return i < 0 || !free.length ? pc(name) : ` pc${free[i % free.length]}`;
  };
  // The color for one shift or schedule entry.
  const tint = x => ro ? (byPatient ? ppc(patientName(x)) : cc(x.owner)) : pc(x.person);
  // A patient's name with its square chip, and a caregiver's with its dot, when color coded.
  const PatientTag = ({ name }) => colorPats
    ? <span className={`tag${ppc(name)}`}><span className="dot sq"></span><b>{name}</b></span> : <b>{name}</b>;
  const CaregiverTag = ({ id, before = "" }) => colorCgs
    ? <span className={`tag${cc(id)}`}><span className="dot"></span>{before}{cgName(id)}</span> : <>{before}{cgName(id)}</>;
  return { ro, cgName, sharedCaregivers, patientsOf, colorCgs, colorPats, byPatient, patientName, ppc, tint, PatientTag, CaregiverTag };
}
