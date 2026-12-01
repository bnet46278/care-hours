// The chart card: Week / 2 weeks / Month, the Worked and Schedule boxes, the total, a bar per day, and day details.
import { useEffect, useState } from "react";
import { pc } from "../store.jsx";
import { useUi } from "../ui.jsx";
import { useLook, cc } from "../look.jsx";
import HeldNote from "./HeldNote.jsx";
import { usePeriod } from "../usePeriod.js";
import { occurrences, schedHours } from "../lib/schedule.js";
import { maxAhead, periodTitle } from "../lib/period.js";
import { addDays, dateVal, dayFmt, dayShort, daysLabel, dur, endOf, hrs, parseDate, sameDay, samePerson, shortFmt, tFmt, wdFmt, DAY, HOUR, WEEK_ORDER } from "../lib/util.js";

const RANGES = [["week", "Week"], ["2weeks", "2 weeks"], ["month", "Month"]];

export default function WeekCard() {
  const ui = useUi();
  const { R, occ, inRange } = usePeriod();
  const look = useLook();
  const { rangeMode, offset, showShifts: W, showSched: S, selDay } = ui;
  // Totals with a shift on the clock keep counting.
  const [, tick] = useState(0);
  const live = inRange.some(s => !s.end);
  useEffect(() => { if (!live) return; const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t); }, [live]);

  const days = R.days, today = new Date();
  const onDay = (list, d) => list.filter(s => sameDay(new Date(s.start), d));
  const workedByDay = days.map(d => onDay(inRange, d).reduce((t, s) => t + (endOf(s) - s.start), 0));
  const schedByDay = days.map(d => schedHours(occ.filter(o => sameDay(new Date(o.start), d))));
  const worked = workedByDay.reduce((a, b) => a + b, 0);
  const scheduled = schedHours(occ);
  const total = W ? worked : scheduled;
  const atMax = offset >= maxAhead(rangeMode, S);
  const max = Math.max(8 * HOUR, ...(W ? workedByDay : []), ...(S ? schedByDay : []));

  // Hours on day d, worked or scheduled, in parts by patient on caregiver screens and by caregiver on payer
  // screens (by patient there too when one caregiver shows, caring for 2 or more patients).
  const parts = (d, sched) => {
    const m = new Map();
    const byPat = !look.ro || look.byPatient;
    const add = (x, ms) => {
      const k = byPat ? samePerson(x.person) : x.owner, name = byPat ? look.patientName(x) : look.cgName(x.owner);
      if (!m.has(k)) m.set(k, { key: k, name, cls: look.tint(x), ms: 0 });
      m.get(k).ms += ms;
    };
    if (sched) occ.forEach(o => { if (o.kind !== "off" && !o.cancelled && sameDay(new Date(o.start), d)) add(o, o.end - o.start); });
    else onDay(inRange, d).forEach(s => add(s, endOf(s) - s.start));
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  // One bar: shifts worked (bold colors, green border) or scheduled (muted colors, gray border).
  const bar = (d, ms, sched) => (
    <div className={`track ${sched ? "sched" : "worked"}`} title={`${dur(ms)} ${sched ? "scheduled" : "worked"}`}>
      {ms > 0 && <div className="fill stack" style={{ height: `${Math.max(4, (ms / max) * 100)}%` }}>
        {parts(d, sched).map(p => <div key={p.key} className={`seg${p.cls}`} style={{ flex: p.ms }} />)}</div>}
    </div>);
  const cal = rangeMode !== "week";
  const lead = cal ? (days[0].getDay() + 6) % 7 : 0;   // blank cells before the 1st of the month
  const trail = cal ? (7 - (lead + days.length) % 7) % 7 : 0;
  const h = ms => ms ? (ms / HOUR).toFixed(1) : "–";
  const blanks = (n, k) => Array.from({ length: n }, (_, i) => <div key={k + i} className="day blank" aria-hidden="true" />);

  return (
    <section className="week listcard" aria-label="Hours by period">
      <div className="seg3" role="group" aria-label="Show hours for">
        {RANGES.map(([m, label]) => <button key={m} type="button" aria-pressed={rangeMode === m} onClick={() => rangeMode !== m && ui.setRangeMode(m)}>{label}</button>)}
      </div>
      <div className="showpick" role="group" aria-label="Show">
        <label className="checkline showbox worked"><input type="checkbox" checked={W} onChange={e => ui.setShow("shifts", e.target.checked)} /> <span className="swatch"></span>Worked</label>
        <label className="checkline showbox sched"><input type="checkbox" checked={S} onChange={e => ui.setShow("sched", e.target.checked)} /> <span className="swatch"></span>Schedule</label>
      </div>
      <div className="weekhead">
        <h2>{periodTitle(rangeMode, offset, R)}</h2>
        <div className="nav">
          <button className="ghost" aria-label="Previous" onClick={() => ui.setOffset(offset - 1)}>‹</button>
          {offset !== 0 && <button className="ghost" onClick={() => ui.setOffset(0)}>Today</button>}
          <button className="ghost" aria-label="Next" disabled={atMax} style={{ visibility: atMax ? "hidden" : "visible" }} onClick={() => ui.setOffset(offset + 1)}>›</button>
        </div>
      </div>
      <div className="total"><b className="num">{total ? dur(total) : "0h"}</b>
        <span>{(total / HOUR).toFixed(2)} hours {W ? "worked" : "scheduled"} · {shortFmt.format(R.start)}–{shortFmt.format(days[days.length - 1])}</span></div>
      {(W ? scheduled > 0 : worked > 0) && <div className="vs">{W ? <>Scheduled: <b>{hrs(scheduled)}</b></> : <>Worked: <b>{hrs(worked)}</b></>}</div>}
      <HeldNote R={R} />
      <div className={`bars r-${rangeMode}${W && S ? " duo" : ""}`}>
        {cal && WEEK_ORDER.map(n => <div key={"h" + n} className="dow">{dayShort(n)}</div>)}
        {blanks(lead, "a")}
        {days.map((d, i) => {
          const w = workedByDay[i], s = schedByDay[i], key = dateVal(d);
          const label = `${dayFmt.format(d)}, ${[W && `${w ? dur(w) : "nothing"} worked`, S && `${s ? dur(s) : "nothing"} scheduled`].filter(Boolean).join(", ")}`;
          return (
            <button key={key} type="button" className={`day${sameDay(d, today) ? " is-today" : ""}`} aria-pressed={selDay === key}
              aria-label={`${label}. Show details`} onClick={() => ui.setSelDay(selDay === key ? null : key)}>
              <div className="tracks">{W && bar(d, w, false)}{S && bar(d, s, true)}</div>
              <div className="dname">{cal ? d.getDate() : wdFmt.format(d)}</div>
              <div className="dhrs">{W && S && (w || s) ? <><span className="hw">{h(w)}</span><span className="hs">{h(s)}</span></> : h(W && S ? 0 : W ? w : s)}</div>
            </button>);
        })}
        {blanks(trail, "z")}
      </div>
      <DayDetail />
    </section>
  );
}

// The day tapped in the chart: what was worked and what was scheduled.
function DayDetail() {
  const ui = useUi();
  const look = useLook();
  const { R, shifts, sched } = usePeriod();
  const { selDay, showShifts, showSched, myPatient, sharedCaregiver } = ui;
  const ro = look.ro;
  if (!selDay || parseDate(selDay) < R.start || parseDate(selDay) >= R.end) return null;
  const d = parseDate(selDay), ds = d.getTime(), de = addDays(d, 1).getTime();
  const worked = shifts.filter(s => sameDay(new Date(s.start), d)).sort((a, b) => a.start - b.start);
  const occ = occurrences(sched, ds - DAY, de).filter(o => o.kind === "off" ? (o.start < de && o.end > ds) : sameDay(new Date(o.start), d));
  const wMs = worked.reduce((t, s) => t + (endOf(s) - s.start), 0), sMs = schedHours(occ);
  const range = (a, b) => `${tFmt.format(new Date(a))} – ${b ? tFmt.format(new Date(b)) : "now"}${b && !sameDay(new Date(a), new Date(b)) ? " (next day)" : ""}`;
  // Payers: the patient's square chip and the caregiver's dot, each when color coded.
  const pname = x => ro ? <look.PatientTag name={look.patientName(x)} /> : <><span className="dot"></span><b>{x.person || "No patient"}</b></>;
  const by = x => ro && <> · <look.CaregiverTag id={x.owner} before="by " /></>;
  // Who this day is about, right after the date: patients for caregivers, caregivers for payers.
  const who = new Map();
  const note = (key, name, cls, sq) => { if (key && !who.has(key)) who.set(key, { key, name, cls, sq }); };
  for (const x of [...worked, ...occ]) {
    if (ro && !look.byPatient) note(x.owner, look.cgName(x.owner), look.colorCgs ? cc(x.owner) : "");
    else if (x.kind !== "off" && x.person) note(samePerson(x.person), look.patientName(x), ro ? look.ppc(look.patientName(x)) : pc(x.person), ro);
  }
  if (!who.size && !ro && myPatient !== "all") note(myPatient, myPatient, pc(myPatient));
  if (!who.size && ro && sharedCaregiver !== "all" && !look.byPatient) note(sharedCaregiver, look.cgName(sharedCaregiver), look.colorCgs ? cc(sharedCaregiver) : "");
  const names = [...who.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="daydetail">
      <div className="rowline"><h3>{dayFmt.format(d)}{names.length > 0 && <> <span className="whosep">·</span> <span className="whos">
        {names.map(w => <span key={w.key} className={`who${w.cls}`}><span className={`dot${w.sq ? " sq" : ""}`}></span>{w.name}</span>)}</span></>}</h3>
        <button type="button" className="link" onClick={() => ui.setSelDay(null)}>Close</button></div>
      <p className="vs">Worked <b>{hrs(wMs)}</b> · Scheduled <b>{hrs(sMs)}</b></p>
      {showShifts && <><span className="label">Worked</span>
        {worked.length ? worked.map(s => (
          <div key={(s.owner || "") + s.id} className={`occ tinted${look.tint(s)}`}><div className="range">{range(s.start, s.end)}</div><div className="dur">{dur(endOf(s) - s.start)}</div>
            <div className="meta">{pname(s)}{by(s)}{s.note ? " · " + s.note : ""}{!s.end ? " · on the clock" : ""}</div></div>))
          : <p className="hint">No shifts logged.</p>}</>}
      {showSched && <><span className="label">Scheduled</span>
        {occ.length ? occ.map(o => {
          if (o.kind === "off") {
            const a = Math.max(o.start, ds), b = Math.min(o.end, de);
            const when = a === ds && b === de ? "All day" : `${tFmt.format(new Date(a))} – ${b === de ? "midnight" : tFmt.format(new Date(b))}`;
            return ro
              ? <div key={o.owner + o.e.id + o.start} className={`occ off tinted${look.byPatient ? "" : cc(o.owner)}`}><div className="range">{when}</div><div className="dur"></div>
                  <div className="meta"><look.CaregiverTag id={o.owner} /> unavailable</div></div>
              : <div key={o.e.id + o.start} className="occ off"><div className="range">{when}</div><div className="dur"></div><div className="meta"><span className="pill">Time off</span></div></div>;
          }
          return (
            <div key={o.owner + o.e.id + o.start} className={`occ tinted${look.tint(o)}${o.cancelled ? " cancel" : ""}`}><div className="range">{range(o.start, o.end)}</div><div className="dur">{dur(o.end - o.start)}</div>
              <div className="meta">{pname(o)}{by(o)}{!ro && <> · {o.e.kind === "weekly" ? `Repeats ${daysLabel(o.e.days)}` : "One time"}</>}
                {o.cancelled && <> · <span className="pill">{ro ? "Caregiver unavailable" : "Time off"}</span></>}{o.note ? " · " + o.note : ""}</div></div>);
        }) : <p className="hint">Nothing scheduled.</p>}</>}
    </div>
  );
}
