// Hours by patient for the period on screen. Each name has its color dot, so it's also the chart's color key.
import { pc } from "../store.jsx";
import { useUi } from "../ui.jsx";
import { usePeriod } from "../usePeriod.js";
import { periodTitle } from "../lib/period.js";
import { addDays, endOf, hrs, samePerson, shortFmt } from "../lib/util.js";

export default function HoursBox() {
  const { rangeMode, offset } = useUi();
  const { R, occ, inRange } = usePeriod();
  const rows = new Map();
  const row = x => {
    const k = samePerson(x.person);
    if (!rows.has(k)) rows.set(k, { key: k, name: x.person || "No patient", cls: pc(x.person), worked: 0, sched: 0 });
    return rows.get(k);
  };
  for (const s of inRange) row(s).worked += endOf(s) - s.start;
  for (const o of occ) if (o.kind !== "off" && !o.cancelled) row(o).sched += o.end - o.start;
  const list = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) return null;
  const dates = `${shortFmt.format(R.start)} – ${shortFmt.format(addDays(R.end, -1))}`;
  const title = periodTitle(rangeMode, offset, R);
  const sum = k => list.reduce((t, r) => t + r[k], 0);
  return (
    <div className="bycg">
      <div className="bycg-head"><span className="label">Hours by patient</span>
        <span className="bycg-dates">{title === dates ? title : `${title} · ${dates}`}</span></div>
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
