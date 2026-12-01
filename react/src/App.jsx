// The page: the header, the patient (or caregiver) filter, the tabs, and the cards for the tab showing.
// Caregivers: Care Hours (| Caregivers, if someone shares hours with them) | Patients.
// Payers: Care Hours, showing what caregivers share with them | Caregivers.
import { useEffect, useState } from "react";
import { useData, patients, seedColors, activeShift } from "./store.jsx";
import { useUi } from "./ui.jsx";
import { useOnline } from "./online.jsx";
import { useLook, cc } from "./look.jsx";
import { caregiverColorIndex } from "./lib/storage.js";
import { dayFmt, samePerson, tFmt } from "./lib/util.js";
import Clock from "./components/Clock.jsx";
import WeekCard from "./components/WeekCard.jsx";
import HoursBox from "./components/HoursBox.jsx";
import PlanCard, { SharedPlanCard } from "./components/PlanCard.jsx";
import WorkedCard from "./components/WorkedCard.jsx";
import PatientsCard from "./components/PatientsCard.jsx";
import SyncCard from "./components/SyncCard.jsx";
import AccountCard from "./components/AccountCard.jsx";
import Messages, { unreadCount } from "./components/Messages.jsx";

const standalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;

export default function App() {
  const { data } = useData();
  const ui = useUi();
  const on = useOnline();
  const look = useLook();
  seedColors(data);
  look.sharedCaregivers.forEach(caregiverColorIndex);
  const pats = patients(data);
  const { view } = ui;
  const ro = ui.readOnly, payer = on.isPayer;
  const hasShared = on.signedIn && on.sharedPatients.length > 0;

  // Payers (and clients) land on the payer side of the tab they're on; caregivers on their own side.
  // Only leave a shared view that has nothing left; never move someone off the tab they chose.
  useEffect(() => {
    if (payer) {
      const to = { mine: "all", people: "ppeople", shared: "all" }[view];
      if (to) ui.fitView(to);
    } else if (ro && !(view === "shared" && hasShared)) ui.fitView(view === "ppeople" ? "people" : "mine");
  }, [payer, ro, view, hasShared]);   // eslint-disable-line react-hooks/exhaustive-deps
  // A patient (or caregiver) who's no longer on the list falls back to all of them.
  useEffect(() => {
    if (ui.myPatient !== "all" && !pats.some(p => samePerson(p) === ui.myPatient)) ui.setMyPatient("all");
    if (ui.sharedCaregiver !== "all" && !look.sharedCaregivers.includes(ui.sharedCaregiver)) ui.setSharedCaregiver("all");
  });

  function pickPatient(v) {
    ui.setMyPatient(v);
    // Everything below follows the patient picked, including the next clock-in.
    if (v !== "all" && !activeShift(data)) ui.setDraftPerson(pats.find(p => samePerson(p) === v) || v);
  }
  const unread = unreadCount(on);
  const waiting = on.signedIn ? on.patientRequests.filter(r => r.requester !== on.me.id).length : 0;
  const badge = unread + waiting;
  const peopleLabel = payer ? "Caregivers" : "Patients";
  const said = [unread ? `${unread} unread` : "", waiting ? `${waiting} waiting for your approval` : ""].filter(Boolean).join(", ");
  const msgs = view === "msgs";
  const people = view === "people" || view === "ppeople";
  const home = view === "mine" || view === "all";
  const charts = !msgs && !people;   // the chart, hours and lists show on these views

  const goHome = () => { ui.setView(payer ? "all" : "mine"); if (payer) on.refreshShared(); };
  const goPeople = () => { ui.setView(payer ? "ppeople" : "people"); if (on.signedIn) { on.loadCardSharing(); on.refreshMessaging(); } };
  const goShared = () => { ui.setView("shared"); on.refreshShared(); };

  // Payers have nothing to sync or share: on their screens the Account Card is all there is.
  const payerScreen = ro || (msgs && payer);
  const foot = msgs ? "Only you and the person you're writing to can read your messages."
    : ro ? "You're viewing hours someone shared with you. Only they can change them, and they can stop sharing at any time."
    : on.signedIn ? "Your shifts are saved on this device and in your online account. Only you and the people you share with can see them."
    : "Your shifts are saved on this device only. Nobody else can see them. Download a CSV now and then to keep a backup.";

  return (
    <div className="wrap">
      <UpdateBar />
      <header className="top">
        <h1>Care Hours</h1>
        <div className="today">{dayFmt.format(new Date())}</div>
      </header>

      {charts && !ro && pats.length > 0 && (
        <div className="field patientpick">
          <label className="label" htmlFor="myPatient">Show</label>
          <select id="myPatient" value={ui.myPatient} onChange={e => pickPatient(e.target.value)}>
            <option value="all">All patients</option>
            {pats.map(p => <option key={samePerson(p)} value={samePerson(p)}>{p}</option>)}
          </select>
        </div>)}
      {charts && ro && look.sharedCaregivers.length > 0 && (
        <div className="field patientpick">
          <label className="label" htmlFor="ownerPick">Show</label>
          <select id="ownerPick" value={ui.sharedCaregiver} onChange={e => ui.setSharedCaregiver(e.target.value)}>
            <option value="all">All caregivers</option>
            {look.sharedCaregivers.map(id => <option key={id} value={id}>{look.cgName(id)}</option>)}
          </select>
        </div>)}

      {charts && <HoursBox />}

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={home} onClick={goHome}>Care Hours</button>
        {!payer && hasShared && <button role="tab" aria-selected={view === "shared"} onClick={goShared}>Caregivers</button>}
        <button role="tab" aria-selected={people || msgs} aria-label={said ? `${peopleLabel}, ${said}` : peopleLabel} onClick={goPeople}>
          <span>{peopleLabel}</span>{badge > 0 && <span className="badge">{badge}</span>}</button>
      </div>

      {msgs && <Messages />}
      {view === "mine" && <Clock />}
      {charts && <WeekCard />}
      {view === "mine" && ui.showSched && <PlanCard />}
      {((view === "all" && ui.showSched) || view === "shared") && <SharedPlanCard />}
      {((home && ui.showShifts) || view === "shared") && <WorkedCard />}
      {people && <PatientsCard />}

      {!(on.signedIn && payerScreen) && <SyncCard />}
      {ro && charts && <SharedHead />}

      {!standalone && (
        <aside className="install">
          <span className="label">Use it like an app</span>
          <p>On iPhone, tap the Share button in Safari, then <b>Add to Home Screen</b>. Care Hours then opens full screen from its own icon and keeps your shifts safe on this phone.</p>
        </aside>)}

      <AccountCard />
      <p className="foot">{foot}</p>
    </div>
  );
}

// Payer screens: the caregivers who share with you, and when the hours were last loaded.
function SharedHead() {
  const ui = useUi();
  const on = useOnline();
  const look = useLook();
  const cgs = look.sharedCaregivers;
  const one = ui.sharedCaregiver !== "all" ? ui.sharedCaregiver : cgs.length === 1 ? cgs[0] : null;
  const email = id => { const n = on.caregiverNames[id]; return n && n.email && n.email !== look.cgName(id) ? " · " + n.email : ""; };
  return (
    <section className="sharedhead">
      <div className="rowline"><span className="label">Caregivers who share with you</span><span className="readonly">View only</span></div>
      <div>{one
        ? <><h2 className={cc(one).trim()}><span className="dot"></span>{look.cgName(one)}</h2>
            <p className="hint">Caring for {look.patientsOf(one).join(", ")}{email(one)}</p></>
        : <><h2>All caregivers</h2>{cgs.map(id => <p key={id} className={`hint${cc(id)}`}><span className="dot"></span><b>{look.cgName(id)}</b> · caring for {look.patientsOf(id).join(", ")}</p>)}</>}
      </div>
      <div className="rowline">
        <span className="hint">{on.sharedErr || (on.sharedLoadedAt ? "Updated " + tFmt.format(new Date(on.sharedLoadedAt)) : "")}</span>
        <button className="ghost" onClick={on.refreshShared}>Refresh</button>
      </div>
    </section>);
}

// When a newer version takes over in the background, offer a one-tap refresh (never reload on its own, so
// nothing being typed is lost). The very first install isn't an update, so it's skipped.
function UpdateBar() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || import.meta.env.DEV) return;
    const hadVersion = !!navigator.serviceWorker.controller;
    const onChange = () => { if (hadVersion) setReady(true); };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    let reg = null;
    const visible = () => { if (document.visibilityState === "visible" && reg) reg.update().catch(() => {}); };
    navigator.serviceWorker.register("sw.js").then(r => { reg = r; document.addEventListener("visibilitychange", visible); }).catch(() => {});
    return () => { navigator.serviceWorker.removeEventListener("controllerchange", onChange); document.removeEventListener("visibilitychange", visible); };
  }, []);
  if (!ready) return null;
  return (
    <div className="updatebar" role="status">
      <span>A new version of Care Hours is ready.</span>
      <button type="button" className="btn" onClick={() => location.reload()}>Refresh</button>
    </div>);
}
