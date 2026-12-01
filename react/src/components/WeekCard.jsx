// The chart card: Week / 2 weeks / Month, the Worked and Schedule boxes, the total, a bar per day, and day details.
import { useEffect, useState } from "react";
import { pc } from "../store.jsx";
import { useUi } from "../ui.jsx";
import { usePeriod } from "../usePeriod.js";
import { occurrences, schedHours } from "../lib/schedule.js";
import { maxAhead, periodTitle } from "../lib/period.js";
import { addDays, dateVal, dayFmt, dayShort, daysLabel, dur, endOf, hrs, parseDate, sameDay, samePerson, shortFmt, tFmt, wdFmt, DAY, HOUR, WEEK_ORDER } from "../lib/util.js";

const RANGES = [["week", "Week"], ["2weeks", "2 weeks"], ["month", "Month"]];

export default function WeekCard() {
  const ui = useUi();
  const { R, occ, inRange } = usePeriod();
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

  // Hours on day d, worked or scheduled, in parts by patient.
  const parts = (d, sched) => {
    const m = new Map();
    const add = (x, ms) => {
      const k = samePerson(x.person);
      if (!m.has(k)) m.set(k, { key: k, name: x.person, cls: pc(x.person), ms: 0 });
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
  const { R, shifts, sched } = usePeriod();
  const { selDay, showShifts, showSched, myPatient } = ui;
  if (!selDay || parseDate(selDay) < R.start || parseDate(selDay) >= R.end) return null;
  const d = parseDate(selDay), ds = d.getTime(), de = addDays(d, 1).getTime();
  const worked = shifts.filter(s => sameDay(new Date(s.start), d)).sort((a, b) => a.start - b.start);
  const occ = occurrences(sched, ds - DAY, de).filter(o => o.kind === "off" ? (o.start < de && o.end > ds) : sameDay(new Date(o.start), d));
  const wMs = worked.reduce((t, s) => t + (endOf(s) - s.start), 0), sMs = schedHours(occ);
  const range = (a, b) => `${tFmt.format(new Date(a))} – ${b ? tFmt.format(new Date(b)) : "now"}${b && !sameDay(new Date(a), new Date(b)) ? " (next day)" : ""}`;
  const pname = x => <><span className="dot"></span><b>{x.person || "No patient"}</b></>;
  // Who this day is about, right after the date.
  const who = new Map();
  for (const x of [...worked, ...occ]) if (x.kind !== "off" && x.person && !who.has(samePerson(x.person))) who.set(samePerson(x.person), x.person);
  if (!who.size && myPatient !== "all") who.set(myPatient, myPatient);
  const names = [...who.values()].sort((a, b) => a.localeCompare(b));

  return (
    <div className="daydetail">
      <div className="rowline"><h3>{dayFmt.format(d)}{names.length > 0 && <> <span className="whosep">·</span> <span className="whos">
        {names.map(n => <span key={n} className={`who${pc(n)}`}><span className="dot"></span>{n}</span>)}</span></>}</h3>
        <button type="button" className="link" onClick={() => ui.setSelDay(null)}>Close</button></div>
      <p className="vs">Worked <b>{hrs(wMs)}</b> · Scheduled <b>{hrs(sMs)}</b></p>
      {showShifts && <><span className="label">Worked</span>
        {worked.length ? worked.map(s => (
          <div key={s.id} className={`occ tinted${pc(s.person)}`}><div className="range">{range(s.start, s.end)}</div><div className="dur">{dur(endOf(s) - s.start)}</div>
            <div className="meta">{pname(s)}{s.note ? " · " + s.note : ""}{!s.end ? " · on the clock" : ""}</div></div>))
          : <p className="hint">No shifts logged.</p>}</>}
      {showSched && <><span className="label">Scheduled</span>
        {occ.length ? occ.map(o => {
          if (o.kind === "off") {
            const a = Math.max(o.start, ds), b = Math.min(o.end, de);
            const when = a === ds && b === de ? "All day" : `${tFmt.format(new Date(a))} – ${b === de ? "midnight" : tFmt.format(new Date(b))}`;
            return <div key={o.e.id + o.start} className="occ off"><div className="range">{when}</div><div className="dur"></div><div className="meta"><span className="pill">Time off</span></div></div>;
          }
          return (
            <div key={o.e.id + o.start} className={`occ tinted${pc(o.person)}${o.cancelled ? " cancel" : ""}`}><div className="range">{range(o.start, o.end)}</div><div className="dur">{dur(o.end - o.start)}</div>
              <div className="meta">{pname(o)} · {o.e.kind === "weekly" ? `Repeats ${daysLabel(o.e.days)}` : "One time"}
                {o.cancelled && <> · <span className="pill">Time off</span></>}{o.note ? " · " + o.note : ""}</div></div>);
        }) : <p className="hint">Nothing scheduled.</p>}</>}
    </div>
  );
}
