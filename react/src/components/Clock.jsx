// The time clock: Clock in for a patient, the running timer and notes, Clock out.
import { useEffect, useState } from "react";
import { useData, activeShift, liveSched, matchPatient } from "../store.jsx";
import { useUi } from "../ui.jsx";
import { occurrences } from "../lib/schedule.js";
import { addDays, clockText, newId, sameDay, shortFmt, tFmt, tidyName } from "../lib/util.js";
import PatientSelect from "./PatientSelect.jsx";

function useNow(ms) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

export default function Clock() {
  const { data, putShift } = useData();
  const { draftPerson, setDraftPerson, setOffset } = useUi();
  const a = activeShift(data);
  const now = useNow(1000);
  const [err, setErr] = useState("");

  function clockIn(person) {
    const p = tidyName(person);
    if (!p) { setErr("Choose a patient to clock in."); document.getElementById("personIn")?.focus(); return; }
    setOffset(0);
    putShift({ id: newId(), start: Date.now(), end: null, person: matchPatient(data, p), note: "" });
  }
  // Each shift on the clock has its own note box (keyed by the shift).
  if (a) return <OnClock key={a.id} a={a} now={now} />;


  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const todays = occurrences(liveSched(data).map(e => ({ ...e, owner: "me" })), t0.getTime(), addDays(t0, 1).getTime())
    .filter(o => o.kind !== "off" && !o.cancelled && sameDay(new Date(o.start), t0) && o.end > now);
  return (
    <section className="clock" aria-live="polite">
      <div className="status"><span className="dot"></span>Off the clock</div>
      {todays.length > 0 && (
        <div className="todayplan"><span className="label">Scheduled today</span>
          {todays.map(o => (
            <button key={o.e.id + o.start} className="ghost" onClick={() => clockIn(o.person)}>
              Clock in for <b>{o.person}</b> · {tFmt.format(new Date(o.start))} – {tFmt.format(new Date(o.end))}</button>))}
        </div>)}
      <div className="field"><label className="label" htmlFor="personIn">Patient</label>
        <PatientSelect id="personIn" value={draftPerson} onChange={v => { setDraftPerson(v); setErr(""); }} />
        <div className="err" role="alert">{err}</div></div>
      <button className="big" onClick={() => clockIn(draftPerson)}>Clock in</button>
    </section>
  );
}

function OnClock({ a, now }) {
  const { putShift } = useData();
  const { setDraftPerson } = useUi();
  const [note, setNote] = useState(a.note || "");
  function clockOut() {
    setDraftPerson(a.person || "");
    putShift({ ...a, end: Math.max(Date.now(), a.start), note });
  }
  // Save the note when leaving the box, so it isn't lost if the app closes.
  function saveNote() { if (note !== (a.note || "")) putShift({ ...a, note }); }
  return (
      <section className="clock on" aria-live="polite">
        <div className="status"><span className="dot"></span>On the clock{a.person ? ` · ${a.person}` : ""}</div>
        <div><div className="timer">{clockText(now - a.start)}</div>
          <div className="since">Started at {tFmt.format(new Date(a.start))}{sameDay(new Date(a.start), new Date()) ? "" : ", " + shortFmt.format(new Date(a.start))}</div></div>
        <div className="field"><label className="label" htmlFor="noteIn">Notes for this shift</label>
          <textarea id="noteIn" placeholder="Meals, medications given, errands, anything to remember"
            value={note} onChange={e => setNote(e.target.value)} onBlur={saveNote} /></div>
        <button className="big out" onClick={clockOut}>Clock out</button>
      </section>
  );
}
