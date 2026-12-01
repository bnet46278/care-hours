// The page: the header, the patient filter, the tabs, and the cards for the tab showing.
import { useEffect } from "react";
import { useData, patients, seedColors, activeShift } from "./store.jsx";
import { useUi } from "./ui.jsx";
import { dayFmt, samePerson } from "./lib/util.js";
import Clock from "./components/Clock.jsx";
import WeekCard from "./components/WeekCard.jsx";
import HoursBox from "./components/HoursBox.jsx";
import PlanCard from "./components/PlanCard.jsx";
import WorkedCard from "./components/WorkedCard.jsx";
import PatientsCard from "./components/PatientsCard.jsx";

const standalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;

export default function App() {
  const { data } = useData();
  const ui = useUi();
  seedColors(data);
  const pats = patients(data);
  // A patient who's no longer on the list falls back to all patients.
  useEffect(() => {
    if (ui.myPatient !== "all" && !pats.some(p => samePerson(p) === ui.myPatient)) ui.setMyPatient("all");
  });
  const home = ui.view === "mine";

  function pickPatient(v) {
    ui.setMyPatient(v);
    // Everything below follows the patient picked, including the next clock-in.
    if (v !== "all" && !activeShift(data)) ui.setDraftPerson(pats.find(p => samePerson(p) === v) || v);
  }

  return (
    <div className="wrap">
      <header className="top">
        <h1>Care Hours</h1>
        <div className="today">{dayFmt.format(new Date())}</div>
      </header>

      {home && pats.length > 0 && (
        <div className="field patientpick">
          <label className="label" htmlFor="myPatient">Show</label>
          <select id="myPatient" value={ui.myPatient} onChange={e => pickPatient(e.target.value)}>
            <option value="all">All patients</option>
            {pats.map(p => <option key={samePerson(p)} value={samePerson(p)}>{p}</option>)}
          </select>
        </div>)}

      {home && <HoursBox />}

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={home} onClick={() => ui.setView("mine")}>Care Hours</button>
        <button role="tab" aria-selected={!home} onClick={() => ui.setView("people")}>Patients</button>
      </div>

      {home ? <>
        <Clock />
        <WeekCard />
        {ui.showSched && <PlanCard />}
        {ui.showShifts && <WorkedCard />}
      </> : <PatientsCard />}

      {!standalone && (
        <aside className="install">
          <span className="label">Use it like an app</span>
          <p>On iPhone, tap the Share button in Safari, then <b>Add to Home Screen</b>. Care Hours then opens full screen from its own icon and keeps your shifts safe on this phone.</p>
        </aside>)}

      <p className="foot">Saved on this device. This is the React version of Care Hours; sign-in, sync and sharing are in the classic app.</p>
    </div>
  );
}
