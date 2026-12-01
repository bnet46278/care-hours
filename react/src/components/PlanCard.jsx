// The Schedule card: the period's schedule day by day, repeating shifts, upcoming time off, and the add/edit form.
import { useState } from "react";
import { useData, liveSched, matchPatient, mine, pc } from "../store.jsx";
import { useUi } from "../ui.jsx";
import { usePeriod } from "../usePeriod.js";
import { useLook, cc } from "../look.jsx";
import { occurrences, schedHours } from "../lib/schedule.js";
import { maxAhead, offsetFor, periodWords } from "../lib/period.js";
import { addDays, dateVal, dayFmt, dayShort, daysLabel, dur, endOf, newId, parseDate, sameDay, samePerson, shortFmt, tFmt, tidyName, timeLabel, timeVal, WEEK_ORDER } from "../lib/util.js";
import PatientSelect from "./PatientSelect.jsx";

const TITLES = { weekly: "Repeating shift", once: "One-time shift", off: "Time off" };

export default function PlanCard() {
  const { data, putShift, putSched, removeSched } = useData();
  const ui = useUi();
  const { R, occ } = usePeriod();
  const [form, setForm] = useState(null);         // { kind, entry }
  const [confirm, setConfirm] = useState(null);   // entry id waiting for "Delete?"
  const now = Date.now();
  const words = periodWords(ui.rangeMode, ui.offset);

  // A scheduled shift counts as worked when a logged shift for that patient overlaps it.
  const workedFor = o => mine(data).some(s => samePerson(s.person) === samePerson(o.person) && s.start < o.end && endOf(s) > o.start);
  const edit = e => setForm({ kind: e.kind, entry: e });
  const confirmBox = (e, text, style) => confirm === e.id && (
    <div className="confirm" style={style}><span>{text}</span>
      <button className="link danger" onClick={() => { setConfirm(null); removeSched(e.id); }}>Delete</button>
      <button className="link" onClick={() => setConfirm(null)}>Keep it</button></div>);

  function occRow(o, d) {
    const ds = new Date(d); ds.setHours(0, 0, 0, 0);
    const dayStart = ds.getTime(), dayEnd = addDays(ds, 1).getTime(), e = o.e;
    const key = e.id + o.start;
    if (o.kind === "off") {
      const a = Math.max(o.start, dayStart), b = Math.min(o.end, dayEnd);
      const range = a === dayStart && b === dayEnd ? "All day" : `${tFmt.format(new Date(a))} – ${b === dayEnd ? "midnight" : tFmt.format(new Date(b))}`;
      return (
        <div key={key} className="occ off"><div className="range">{range}</div><div className="dur"></div>
          <div className="meta"><span className="pill">Time off</span></div>
          <div className="acts"><button className="link" onClick={() => edit(e)}>Edit</button>
            <button className="link danger" onClick={() => setConfirm(e.id)}>Delete</button></div>
          {confirmBox(e, "Delete this?")}</div>);
    }
    const en = new Date(o.end);
    const worked = !o.cancelled && workedFor(o);
    // Once its time is over, a scheduled shift that wasn't logged can be logged as worked in one tap.
    const canMark = !o.cancelled && !worked && o.end <= now;
    return (
      <div key={key} className={`occ${o.cancelled ? " cancel" : ""} tinted${pc(o.person)}`}>
        <div className="range">{tFmt.format(new Date(o.start))} – {tFmt.format(en)}{!sameDay(new Date(o.start), en) ? " (next day)" : ""}</div>
        <div className="dur">{dur(o.end - o.start)}</div>
        <div className="meta"><span className="dot"></span><b>{o.person}</b> · {e.kind === "weekly" ? `Repeats ${daysLabel(e.days)}` : "One time"}
          {o.cancelled && <> · <span className="pill">Time off</span></>}{worked && <> · <span className="pill done">Worked ✓</span></>}{e.note ? " · " + e.note : ""}</div>
        <div className="acts">
          {canMark && <button className="link" onClick={() => putShift({ id: newId(), start: o.start, end: o.end, person: matchPatient(data, o.person), note: "" })}>Mark worked</button>}
          {/* Skipping one day of a repeating shift is time off for exactly that shift. */}
          {e.kind === "weekly" && !o.cancelled && !worked && <button className="link" onClick={() => {
            const a = new Date(o.start), z = new Date(o.end);
            putSched({ id: newId(), kind: "off", person: "", days: [], onDate: dateVal(a), untilDate: dateVal(z), startTime: timeVal(a), endTime: timeVal(z), note: "" });
          }}>Skip this day</button>}
          <button className="link" onClick={() => edit(e)}>{e.kind === "weekly" ? "Edit series" : "Edit"}</button>
          <button className="link danger" onClick={() => setConfirm(e.id)}>Delete</button></div>
        {confirmBox(e, e.kind === "weekly" ? "Delete every week of this repeating shift?" : "Delete this?")}
      </div>);
  }

  const groups = R.days.map(d => {
    const ds = d.getTime(), de = addDays(d, 1).getTime();
    const items = occ.filter(o => o.kind === "off" ? (o.start < de && o.end > ds) : sameDay(new Date(o.start), d));
    if (!items.length) return null;
    const h = schedHours(items.filter(o => o.kind !== "off"));
    return (
      <div key={ds} className="group"><div className="grouphead"><span className="label">{dayFmt.format(d)}</span><span>{h ? dur(h) : ""}</span></div>
        {items.map(o => occRow(o, d))}</div>);
  }).filter(Boolean);

  const weekly = liveSched(data).filter(e => e.kind === "weekly" && ui.forMyPatient(e))
    .sort((a, b) => a.person.localeCompare(b.person) || a.startTime.localeCompare(b.startTime));
  const offs = liveSched(data).filter(e => e.kind === "off").map(e => ({ e, o: occurrences([{ ...e, owner: "me" }], 0, 8.64e15)[0] }))
    .filter(x => x.o && x.o.end > now).sort((a, b) => a.o.start - b.o.start);
  const patientName = ui.myPatient === "all" ? "" : (weekly.find(e => samePerson(e.person) === ui.myPatient)?.person || ui.myPatient);

  return (
    <section className="plan listcard">
      <div className="loghead">
        <button type="button" className="collapse inline" aria-expanded={ui.schedOpen} onClick={ui.toggleSched}><h2>Schedule</h2><span className="chev" aria-hidden="true"></span></button>
        <div className="tools">
          {Object.keys(TITLES).map(k => <button key={k} className="ghost" onClick={() => setForm({ kind: k, entry: null })}>
            + {k === "weekly" ? "Repeating shift" : k === "once" ? "One-time shift" : "Time off"}</button>)}
        </div>
      </div>
      {form && <PlanForm key={(form.entry?.id || "new") + form.kind} kind={form.kind} entry={form.entry} onClose={() => setForm(null)} />}
      <div hidden={!ui.schedOpen}>
        {groups.length ? <div className="log">{groups}</div>
          : patientName ? <div className="empty">Nothing scheduled for {patientName} {words}.</div>
          : <div className="empty">Nothing scheduled {words}. Add a <b>repeating shift</b> for regular visits, a <b>one-time shift</b>, or <b>time off</b>.</div>}
        <div className="field"><h2>Repeating shifts</h2>
          {weekly.length ? <ul className="rules">{weekly.map(e => (
            <li key={e.id}><span><b>{e.person}</b> · {daysLabel(e.days)}</span>
              <span className="acts"><button className="link" onClick={() => edit(e)}>Edit</button><button className="link danger" onClick={() => setConfirm(e.id)}>Delete</button></span>
              <span className="meta">{timeLabel(e.startTime)} – {timeLabel(e.endTime)} · from {shortFmt.format(parseDate(e.onDate))}{e.untilDate ? " until " + shortFmt.format(parseDate(e.untilDate)) : ""}{e.note ? " · " + e.note : ""}</span>
              {confirmBox(e, "Delete every week of this repeating shift?", { gridColumn: "1/-1" })}</li>))}</ul>
            : <p className="hint">None yet.</p>}</div>
        <div className="field"><h2>Upcoming time off</h2>
          {offs.length ? <ul className="rules">{offs.map(({ e, o }) => {
            const allDay = !e.startTime && !e.endTime, multi = e.untilDate && e.untilDate !== e.onDate;
            const when = allDay ? (multi ? `${shortFmt.format(parseDate(e.onDate))} – ${shortFmt.format(parseDate(e.untilDate))}` : dayFmt.format(parseDate(e.onDate)))
              : `${dayFmt.format(new Date(o.start))} ${tFmt.format(new Date(o.start))} – ${multi ? dayFmt.format(new Date(o.end)) + " " : ""}${tFmt.format(new Date(o.end))}`;
            return (
              <li key={e.id}><span>{when}{allDay ? " · all day" : ""}</span>
                <span className="acts"><button className="link" onClick={() => edit(e)}>Edit</button><button className="link danger" onClick={() => setConfirm(e.id)}>Delete</button></span>
                {confirmBox(e, "Delete this time off?", { gridColumn: "1/-1" })}</li>);
          })}</ul> : <p className="hint">None coming up.</p>}
        </div>
      </div>
    </section>
  );
}

function PlanForm({ kind, entry, onClose }) {
  const { data, putSched } = useData();
  const ui = useUi();
  const v0 = entry || { person: ui.draftPerson || "", days: [], onDate: dateVal(new Date()), untilDate: null,
    startTime: kind === "off" ? null : "09:00", endTime: kind === "off" ? null : "13:00", note: "" };
  const [v, setV] = useState({ person: v0.person, days: v0.days, onDate: v0.onDate, untilDate: kind === "off" ? (v0.untilDate || v0.onDate) : (v0.untilDate || ""),
    startTime: v0.startTime || "", endTime: v0.endTime || "", note: v0.note, allDay: kind === "off" && !v0.startTime && !v0.endTime });
  const [err, setErr] = useState("");
  const set = k => e => setV(x => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const title = TITLES[kind];

  function save(ev) {
    ev.preventDefault();
    const en = { id: entry ? entry.id : newId(), kind, person: "", days: [], onDate: v.onDate.trim(), untilDate: null, startTime: null, endTime: null, note: "",
      updatedAt: entry ? entry.updatedAt : 0 };
    if (!/^\d{4}-\d\d-\d\d$/.test(en.onDate)) return setErr(kind === "off" ? "Enter the first day of your time off." : "Enter a date.");
    if (kind !== "off") {
      en.person = matchPatient(data, tidyName(v.person));
      if (!en.person) return setErr("Choose a patient.");
      en.startTime = v.startTime; en.endTime = v.endTime;
      if (!en.startTime || !en.endTime) return setErr("Enter a start time and an end time.");
      if (en.startTime === en.endTime) return setErr("The end time must be different from the start time.");
      en.note = v.note.trim();
      if (kind === "weekly") {
        en.days = WEEK_ORDER.filter(n => v.days.includes(n));
        if (!en.days.length) return setErr("Pick at least one day of the week.");
        en.untilDate = v.untilDate || null;
        if (en.untilDate && en.untilDate < en.onDate) return setErr("The ending date must be on or after the starting date.");
      }
    } else {
      en.untilDate = v.untilDate || en.onDate;
      if (en.untilDate < en.onDate) return setErr("The last day must be on or after the first day.");
      if (!v.allDay) {
        en.startTime = v.startTime || null; en.endTime = v.endTime || null;
        if (!en.startTime || !en.endTime) return setErr("Enter both times, or choose All day.");
        if (en.untilDate === en.onDate && en.endTime <= en.startTime) return setErr("On a single day, the time you're back must be after the time you start.");
      }
    }
    putSched(en);
    // Jump to the period the entry starts in, so it's visible right away.
    let off = Math.max(-52, Math.min(maxAhead(ui.rangeMode, ui.showSched), offsetFor(ui.rangeMode, parseDate(en.onDate))));
    if (kind === "weekly" && parseDate(en.onDate) < new Date()) off = 0;
    ui.setOffset(off);
    onClose();
  }

  const toggleDay = n => setV(x => ({ ...x, days: x.days.includes(n) ? x.days.filter(d => d !== n) : [...x.days, n] }));
  const times = (a = "Start", b = "End") => (
    <div className="row2"><div className="field"><label className="label" htmlFor="pStart">{a}</label><input type="time" id="pStart" value={v.startTime} onChange={set("startTime")} /></div>
      <div className="field"><label className="label" htmlFor="pEnd">{b}</label><input type="time" id="pEnd" value={v.endTime} onChange={set("endTime")} /></div></div>);
  const patient = <div className="field"><label className="label" htmlFor="pPerson">Patient</label><PatientSelect id="pPerson" value={v.person} onChange={p => setV(x => ({ ...x, person: p }))} /></div>;
  const note = <div className="field"><label className="label" htmlFor="pNote">Notes</label><textarea id="pNote" placeholder="Anything to remember for these visits" value={v.note} onChange={set("note")} /></div>;

  return (
    <form className="form" noValidate onSubmit={save}>
      <h2>{entry ? "Edit " + title.toLowerCase() : "Add " + title.toLowerCase()}</h2>
      {kind === "weekly" && <>{patient}
        <div className="field"><span className="label">Repeats on</span><div className="daypick">{WEEK_ORDER.map(n => (
          <label key={n}><input type="checkbox" checked={v.days.includes(n)} onChange={() => toggleDay(n)} />{dayShort(n)}</label>))}</div></div>
        {times()}
        <div className="row2"><div className="field"><label className="label" htmlFor="pFrom">Starting</label><input type="date" id="pFrom" value={v.onDate} onChange={set("onDate")} /></div>
          <div className="field"><label className="label" htmlFor="pUntil">Ending (optional)</label><input type="date" id="pUntil" value={v.untilDate} onChange={set("untilDate")} /></div></div>
        {note}</>}
      {kind === "once" && <>{patient}
        <div className="field"><label className="label" htmlFor="pFrom">Date</label><input type="date" id="pFrom" value={v.onDate} onChange={set("onDate")} /></div>
        {times()}{note}</>}
      {kind === "off" && <>
        <div className="row2"><div className="field"><label className="label" htmlFor="pFrom">From</label><input type="date" id="pFrom" value={v.onDate} onChange={set("onDate")} /></div>
          <div className="field"><label className="label" htmlFor="pUntil">To</label><input type="date" id="pUntil" value={v.untilDate} onChange={set("untilDate")} /></div></div>
        <label className="checkline"><input type="checkbox" checked={v.allDay} onChange={set("allDay")} /> All day</label>
        {!v.allDay && times("Starting at (first day)", "Back at (last day)")}
        <p className="hint">Scheduled shifts during time off are skipped. People you share with see only that you're unavailable.</p></>}
      <div className="err" role="alert">{err}</div>
      <div className="formacts"><button className="btn" type="submit">{entry ? "Save changes" : "Add to schedule"}</button>
        <button className="ghost" type="button" onClick={onClose}>Cancel</button></div>
    </form>
  );
}

// Payer screens: the schedule caregivers share, day by day, view only. Time off shows as "unavailable".
export function SharedPlanCard() {
  const ui = useUi();
  const look = useLook();
  const { R, occ } = usePeriod();
  const groups = R.days.map(d => {
    const ds = d.getTime(), de = addDays(d, 1).getTime();
    const items = occ.filter(o => o.kind === "off" ? (o.start < de && o.end > ds) : sameDay(new Date(o.start), d));
    if (!items.length) return null;
    const h = schedHours(items.filter(o => o.kind !== "off"));
    return (
      <div key={ds} className="group"><div className="grouphead"><span className="label">{dayFmt.format(d)}</span><span>{h ? dur(h) : ""}</span></div>
        {items.map(o => {
          const key = o.owner + o.e.id + o.start;
          if (o.kind === "off") {
            const a = Math.max(o.start, ds), b = Math.min(o.end, de);
            const range = a === ds && b === de ? "All day" : `${tFmt.format(new Date(a))} – ${b === de ? "midnight" : tFmt.format(new Date(b))}`;
            return <div key={key} className={`occ off${look.byPatient ? "" : " tinted" + cc(o.owner)}`}><div className="range">{range}</div><div className="dur"></div>
              <div className="meta">{look.colorCgs ? <look.CaregiverTag id={o.owner} /> : <b>{look.cgName(o.owner)}</b>} unavailable</div><div className="acts"></div></div>;
          }
          const en = new Date(o.end);
          return (
            <div key={key} className={`occ${o.cancelled ? " cancel" : ""} tinted${look.tint(o)}`}>
              <div className="range">{tFmt.format(new Date(o.start))} – {tFmt.format(en)}{!sameDay(new Date(o.start), en) ? " (next day)" : ""}</div>
              <div className="dur">{dur(o.end - o.start)}</div>
              <div className="meta"><look.PatientTag name={look.patientName(o)} /> · <look.CaregiverTag id={o.owner} before="by " />
                {o.cancelled && <> · <span className="pill">Caregiver unavailable</span></>}{o.e.note ? " · " + o.e.note : ""}</div>
              <div className="acts"></div></div>);
        })}</div>);
  }).filter(Boolean);
  return (
    <section className="plan listcard">
      <button type="button" className="collapse inline" aria-expanded={ui.schedOpen} onClick={ui.toggleSched}>
        <h2>Scheduled {periodWords(ui.rangeMode, ui.offset)}</h2><span className="chev" aria-hidden="true"></span></button>
      <div hidden={!ui.schedOpen}>{groups.length ? <div className="log">{groups}</div> : <div className="empty">Nothing scheduled.</div>}</div>
    </section>);
}
