// The Worked card: shifts in the period on screen by day, add a missed shift, edit, delete, and download.
import { useState } from "react";
import { useData, clientOf, liveCards, matchPatient, pc } from "../store.jsx";
import { useUi } from "../ui.jsx";
import { usePeriod } from "../usePeriod.js";
import { useOnline } from "../online.jsx";
import { useLook } from "../look.jsx";
import { offsetFor, periodWords } from "../lib/period.js";
import { addDays, dateVal, dayFmt, dur, endOf, newId, sameDay, samePerson, tFmt, tidyName, timeVal, HOUR } from "../lib/util.js";
import PatientSelect from "./PatientSelect.jsx";

export default function WorkedCard() {
  const { data, removeShift } = useData();
  const ui = useUi();
  const { R, inRange } = usePeriod();
  const on = useOnline();
  const look = useLook();
  const ro = look.ro;
  const [form, setForm] = useState(null);       // { shift } (null shift = a new one)
  const [confirm, setConfirm] = useState(null);
  const [dl, setDl] = useState({ open: false, busy: false, err: "" });
  const words = periodWords(ui.rangeMode, ui.offset);
  const patientName = ro || ui.myPatient === "all" ? "" : (inRange.find(s => samePerson(s.person) === ui.myPatient)?.person
    || liveCards(data).find(c => samePerson(c.person) === ui.myPatient)?.person || ui.myPatient);

  const list = [...inRange].sort((a, b) => b.start - a.start);
  const groups = new Map();
  for (const s of list) { const k = dateVal(new Date(s.start)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }

  // Downloads cover the finished shifts in the period on screen, for the patient picked.
  function exportData() {
    const rows = inRange.filter(s => s.end).sort((a, b) => a.start - b.start).map(s => ({ ...s, person: look.patientName(s) }));
    const slug = patientName ? patientName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" : "";
    const period = ui.rangeMode === "month" ? `month-${dateVal(R.start).slice(0, 7)}` : ui.rangeMode === "2weeks" ? `2-weeks-of-${dateVal(R.start)}` : `week-of-${dateVal(R.start)}`;
    return { rows, file: `care-hours-${slug}${period}` };
  }
  const clientNameOf = person => {
    const c = [...liveCards(data), ...data.memberCards, ...on.sharedCards].find(x => samePerson(x.person) === samePerson(person));
    const cl = c && clientOf(data, c);
    return cl && cl.name ? cl.name : "";
  };
  async function download(kind) {
    setDl(d => ({ ...d, busy: kind === "pdf", err: "" }));
    try {
      const { rows, file } = exportData();
      if (kind === "csv") downloadCsv(rows, file);
      else await downloadPdf(rows, file, R, patientName, clientNameOf);
      setDl({ open: false, busy: false, err: "" });
    } catch (e) {
      setDl({ open: true, busy: false, err: "Couldn't make the PDF. Try again." });
    }
  }

  const empty = ro ? (on.sharedErr || <>No shifts recorded {words}.</>)
    : patientName ? <>No shifts for {patientName} {words}.</>
    : ui.offset === 0 ? <>No shifts yet {words}. Tap <b>Clock in</b> when you start, or add a shift you forgot to record.</>
    : <>No shifts recorded {words}.</>;

  return (
    <section className="log listcard">
      <div className="loghead">
        <button type="button" className="collapse inline" aria-expanded={ui.listOpen} onClick={ui.toggleList}><h2>Worked</h2><span className="chev" aria-hidden="true"></span></button>
        <div className="tools">
          {!ro && <button className="ghost" onClick={() => setForm({ shift: null })}>+ Add a missed shift</button>}
          <button className="ghost" aria-expanded={dl.open} onClick={() => setDl({ open: !dl.open, busy: false, err: "" })}>Download</button>
        </div>
      </div>
      {dl.open && (
        <div className="dlpick" role="group" aria-label="Download as">
          <span className="label">Download as</span>
          <button type="button" className="ghost" onClick={() => download("csv")}>CSV</button>
          <button type="button" className="ghost" disabled={dl.busy} onClick={() => download("pdf")}>{dl.busy ? "Making PDF…" : "PDF"}</button>
          <button type="button" className="link" onClick={() => setDl({ open: false, busy: false, err: "" })}>Cancel</button>
          <span className="err" role="alert">{dl.err}</span>
        </div>)}
      {form && <ShiftForm key={form.shift?.id || "new"} shift={form.shift} onClose={() => setForm(null)} />}
      <div hidden={!ui.listOpen}>
        {!list.length ? <div className="empty">{empty}</div> : (
          <div className="log">{[...groups.values()].map(g => (
            <div key={(g[0].owner || "") + g[0].id} className="group">
              <div className="grouphead"><span className="label">{dayFmt.format(new Date(g[0].start))}</span><span>{dur(g.reduce((a, s) => a + (endOf(s) - s.start), 0))}</span></div>
              {g.map(s => <ShiftRow key={(s.owner || "") + s.id} s={s} look={look} confirming={confirm === s.id} onConfirm={setConfirm}
                onEdit={() => setForm({ shift: s })} onDelete={() => { setConfirm(null); removeShift(s.id); }} />)}
            </div>))}</div>)}
      </div>
    </section>
  );
}

function ShiftRow({ s, look, confirming, onConfirm, onEdit, onDelete }) {
  const ro = look.ro;
  const st = new Date(s.start), live = !s.end, en = live ? null : new Date(s.end);
  const range = `${tFmt.format(st)} – ${live ? "now" : tFmt.format(en)}${en && !sameDay(st, en) ? " (next day)" : ""}`;
  return (
    <div className={`shift${live ? " live" : ""}${s.person ? " tinted" + look.tint(s) : ""}`}>
      <div className="range">{range}</div><div className="dur">{dur(endOf(s) - s.start)}</div>
      <div className="meta">{!s.person ? "No patient" : ro ? <look.PatientTag name={look.patientName(s)} /> : <><span className="dot"></span><b>{s.person}</b></>}
        {ro && <> · <look.CaregiverTag id={s.owner} before="by " /></>}{s.note ? " · " + s.note : ""}{s.failed ? " · Not saved online" : ""}</div>
      <div className="acts">{!live && !ro && <><button className="link" onClick={onEdit}>Edit</button>
        <button className="link danger" onClick={() => onConfirm(s.id)}>Delete</button></>}</div>
      {confirming && <div className="confirm"><span>Delete this shift?</span>
        <button className="link danger" onClick={onDelete}>Delete</button>
        <button className="link" onClick={() => onConfirm(null)}>Keep it</button></div>}
    </div>
  );
}

function ShiftForm({ shift, onClose }) {
  const { data, putShift } = useData();
  const ui = useUi();
  const now = new Date();
  const st = shift ? new Date(shift.start) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0);
  const en = shift ? new Date(shift.end) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 13, 0);
  const [v, setV] = useState({ date: dateVal(st), start: timeVal(st), end: timeVal(en), person: shift ? shift.person : ui.draftPerson, note: shift ? shift.note : "" });
  const [err, setErr] = useState("");
  const set = k => e => setV(x => ({ ...x, [k]: e.target.value }));

  const times = (() => {
    if (!v.date || !v.start || !v.end) return null;
    const start = new Date(`${v.date}T${v.start}`).getTime();
    let end = new Date(`${v.date}T${v.end}`).getTime();
    if (isNaN(start) || isNaN(end)) return null;
    let overnight = false;
    if (end <= start) { end = addDays(new Date(end), 1).getTime(); overnight = true; }
    return { start, end, overnight };
  })();

  function save(ev) {
    ev.preventDefault();
    const r = times;
    if (!r) return setErr("Enter a date, a start time and an end time.");
    if (r.end - r.start > 24 * HOUR) return setErr("A shift can't be longer than 24 hours.");
    if (r.end > Date.now() + 60000) return setErr("That shift ends in the future. Use Clock in for a shift that's happening now.");
    const person = tidyName(v.person);
    if (!person) return setErr("Choose a patient.");
    putShift({ id: shift ? shift.id : newId(), start: r.start, end: r.end, person: matchPatient(data, person), note: v.note.trim(), updatedAt: shift ? shift.updatedAt : 0 });
    ui.setOffset(offsetFor(ui.rangeMode, new Date(r.start)));
    onClose();
  }

  return (
    <form className="form" noValidate onSubmit={save}>
      <h2>{shift ? "Edit shift" : "Add a missed shift"}</h2>
      <div className="row3">
        <div className="field"><label className="label" htmlFor="fDate">Date</label><input type="date" id="fDate" value={v.date} onChange={set("date")} autoFocus /></div>
        <div className="field"><label className="label" htmlFor="fStart">Start</label><input type="time" id="fStart" value={v.start} onChange={set("start")} /></div>
        <div className="field"><label className="label" htmlFor="fEnd">End</label><input type="time" id="fEnd" value={v.end} onChange={set("end")} /></div>
      </div>
      <div className="hint">{times ? (times.overnight ? `Ends the next day · ${dur(times.end - times.start)}` : dur(times.end - times.start)) : ""}</div>
      <div className="field"><label className="label" htmlFor="fPerson">Patient</label><PatientSelect id="fPerson" value={v.person} onChange={p => setV(x => ({ ...x, person: p }))} /></div>
      <div className="field"><label className="label" htmlFor="fNote">Notes</label><textarea id="fNote" value={v.note} onChange={set("note")} /></div>
      <div className="err" role="alert">{err}</div>
      <div className="formacts"><button className="btn" type="submit">{shift ? "Save changes" : "Add shift"}</button>
        <button className="ghost" type="button" onClick={onClose}>Cancel</button></div>
    </form>
  );
}

// ---------- downloads ----------
const hoursOf = s => (s.end - s.start) / HOUR;
function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const csvCell = v => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function downloadCsv(rows, file) {
  const lines = [["Date", "Start", "End", "Hours", "Patient", "Notes"]];
  let total = 0;
  for (const s of rows) {
    const h = hoursOf(s); total += h;
    lines.push([dateVal(new Date(s.start)), tFmt.format(new Date(s.start)), tFmt.format(new Date(s.end)), h.toFixed(2), s.person, s.note]);
  }
  lines.push(["Total", "", "", total.toFixed(2), "", ""]);
  saveBlob(new Blob([lines.map(r => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }), file + ".csv");
}
// A timesheet: the patient and dates at the top; then each patient's shifts under their name and their client's, with their total; then the total.
async function downloadPdf(rows, file, R, onlyPatientPicked, clientNameOf) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const fullDate = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const onlyPatient = onlyPatientPicked || (new Set(rows.map(s => s.person)).size === 1 ? rows[0].person : "");
  const lines = [
    `Patient: ${onlyPatient || "All patients"}`,
    onlyPatient && clientNameOf(onlyPatient) ? `Client: ${clientNameOf(onlyPatient)}` : "",
    `Dates: ${fullDate.format(R.start)} to ${fullDate.format(addDays(R.end, -1))}`,
  ].filter(Boolean);
  doc.setFontSize(18); doc.text("Care Hours timesheet", 40, 50);
  doc.setFontSize(11); lines.forEach((t, i) => doc.text(t, 40, 74 + i * 16));
  const head = [["Date", "Time", "Hours", "Notes"]];
  const cols = 4, hcol = 2;
  const sumRow = (label, h, fill) => [{ content: label, colSpan: hcol, styles: { fontStyle: "bold", fillColor: fill } },
    { content: h.toFixed(2), styles: { fontStyle: "bold", halign: "right", fillColor: fill } }, { content: "", colSpan: cols - hcol - 1, styles: { fillColor: fill } }];
  const groups = new Map();
  for (const s of rows) { if (!groups.has(s.person)) groups.set(s.person, []); groups.get(s.person).push(s); }
  const body = [];
  for (const [p, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const cl = clientNameOf(p);
    body.push([{ content: cl ? `${p}   ·   Client: ${cl}` : p, colSpan: cols, styles: { fontStyle: "bold", fontSize: 11, textColor: 20, fillColor: [214, 232, 227] } }]);
    for (const s of list) body.push([fullDate.format(new Date(s.start)), `${tFmt.format(new Date(s.start))} – ${tFmt.format(new Date(s.end))}`, hoursOf(s).toFixed(2), s.note || ""]);
    body.push(sumRow(`Total for ${p}`, list.reduce((t, s) => t + hoursOf(s), 0), [245, 248, 247]));
  }
  if (!body.length) body.push([{ content: "No shifts worked in these dates.", colSpan: cols }]);
  const foot = [sumRow("Total hours", rows.reduce((t, s) => t + hoursOf(s), 0), [214, 232, 227])];
  autoTable(doc, {
    head, body, foot, startY: 74 + lines.length * 16 + 8,
    margin: { left: 40, right: 40 }, styles: { fontSize: 9, cellPadding: 5, overflow: "linebreak", valign: "top" },
    headStyles: { fillColor: [30, 110, 95] }, footStyles: { fillColor: [235, 242, 240], textColor: 20, fontStyle: "bold" },
    showFoot: "lastPage",
    columnStyles: { 0: { cellWidth: 100 }, 1: { cellWidth: 110 }, 2: { cellWidth: 44, halign: "right" } },
  });
  doc.save(file + ".pdf");
}
