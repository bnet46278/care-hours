// Hours for the period on screen: by patient for caregivers, by caregiver for payers. Each name has its color
// dot, so it's also the chart's color key. Payers with 2 or more patients see each caregiver's hours itemized
// by patient.
import { useUi } from "../ui.jsx";
import { usePeriod } from "../usePeriod.js";
import { useLook, cc } from "../look.jsx";
import { periodTitle, periodWords } from "../lib/period.js";
import { addDays, endOf, hrs, samePerson, shortFmt } from "../lib/util.js";

export default function HoursBox() {
  const { rangeMode, offset } = useUi();
  const { R, occ, inRange } = usePeriod();
  const look = useLook();
  const ro = look.ro;
  const rows = new Map();
  const row = x => {
    const k = ro ? x.owner : samePerson(x.person);
    if (!rows.has(k)) rows.set(k, { key: k, name: ro ? look.cgName(x.owner) : (x.person || "No patient"), cls: look.tint(x), worked: 0, sched: 0 });
    return rows.get(k);
  };
  for (const s of inRange) row(s).worked += endOf(s) - s.start;
  for (const o of occ) if (o.kind !== "off" && !o.cancelled) row(o).sched += o.end - o.start;
  const list = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length && !ro) return null;
  const dates = `${shortFmt.format(R.start)} – ${shortFmt.format(addDays(R.end, -1))}`;
  const title = periodTitle(rangeMode, offset, R);
  const sum = k => list.reduce((t, r) => t + r[k], 0);
  const head = (
    <div className="bycg-head"><span className="label">Hours by {ro ? "caregiver" : "patient"}</span>
      <span className="bycg-dates">{title === dates ? title : `${title} · ${dates}`}</span></div>);
  if (ro && look.colorPats && list.length) return <div className="bycg">{head}<Itemized inRange={inRange} occ={occ} /></div>;
  return (
    <div className="bycg">
      {head}
      {!list.length && <p className="hint">No hours {periodWords(rangeMode, offset)}.</p>}
      {list.map(r => (
        <div key={r.key} className={`bycg-item${r.cls}`}>
          <div className="bycg-name"><span className="dot"></span>{r.name}</div>
          <div className="bycg-row"><span>Worked</span><span className="num">{hrs(r.worked)}</span></div>
          <div className="bycg-row"><span>Scheduled</span><span className="num">{hrs(r.sched)}</span></div></div>))}
      {list.length > 1 && (
        <div className="bycg-total">
          <div className="bycg-name">Total</div>
          <div className="bycg-row"><span>Worked</span><span className="num">{hrs(sum("worked"))}</span></div>
          <div className="bycg-row"><span>Scheduled</span><span className="num">{hrs(sum("sched"))}</span></div></div>)}
    </div>
  );
}

// Payers: hours worked and scheduled per caregiver, itemized by patient with a total for each caregiver who has
// 2 or more, then the grand total itemized by patient and totaled.
function Itemized({ inRange, occ }) {
  const look = useLook();
  const cgs = new Map(), all = new Map();
  const add = (x, k, ms) => {
    if (!cgs.has(x.owner)) cgs.set(x.owner, { id: x.owner, name: look.cgName(x.owner), pats: new Map() });
    const pk = samePerson(x.person), name = look.patientName(x);
    for (const m of [cgs.get(x.owner).pats, all]) {
      if (!m.has(pk)) m.set(pk, { key: pk, name, worked: 0, sched: 0 });
      m.get(pk)[k] += ms;
    }
  };
  for (const s of inRange) add(s, "worked", endOf(s) - s.start);
  for (const o of occ) if (o.kind !== "off" && !o.cancelled) add(o, "sched", o.end - o.start);
  const byName = m => [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  const sum = (rows, k) => rows.reduce((t, r) => t + r[k], 0);
  const Grid = ({ rows }) => (
    <div className="bycg-grid">
      <span></span><span className="gh">Worked</span><span className="gh">Scheduled</span>
      {rows.map(r => <Cells key={r.key} r={r} />)}
      {rows.length > 1 && <><span className="gname gtot">Total</span><span className="num gtot">{hrs(sum(rows, "worked"))}</span><span className="num gtot">{hrs(sum(rows, "sched"))}</span></>}
    </div>);
  const Cells = ({ r }) => <><span className="gname"><look.PatientTag name={r.name} /></span><span className="num">{hrs(r.worked)}</span><span className="num">{hrs(r.sched)}</span></>;
  const people = [...cgs.values()].sort((a, b) => a.name.localeCompare(b.name));
  return <>
    {people.map(c => (
      <div key={c.id} className={`bycg-item${look.colorCgs ? cc(c.id) : ""}`}>
        <div className="bycg-name">{look.colorCgs && <span className="dot"></span>}{c.name}</div><Grid rows={byName(c.pats)} /></div>))}
    {people.length > 1 && <div className="bycg-total"><div className="bycg-name">Total</div><Grid rows={byName(all)} /></div>}
  </>;
}
