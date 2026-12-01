// A drop-down of the patient list, with "+ New patient" that adds one right there and picks it.
// A patient no longer on the list still shows on an old shift.
import { useState } from "react";
import { useData, patientList } from "../store.jsx";
import { samePerson } from "../lib/util.js";
import PatientForm from "./PatientForm.jsx";

export default function PatientSelect({ id, value, onChange }) {
  const { data } = useData();
  const [adding, setAdding] = useState(false);
  const list = patientList(data);
  const sel = value ? (list.find(p => samePerson(p) === samePerson(value)) || value) : "";
  const opts = sel && !list.includes(sel) ? [...list, sel] : list;
  return (
    <>
      <select id={id} value={sel} onChange={e => onChange(e.target.value)}>
        <option value="">{list.length ? "Choose a patient" : "No patients yet. Add one first."}</option>
        {opts.map(p => <option key={p} value={p}>{p}</option>)}
      </select>
      {!adding && <button type="button" className="link addpat" onClick={() => setAdding(true)}>+ New patient</button>}
      {adding && (
        <div className="listcard pcnew">
          <PatientForm card={null} nested onDone={name => { setAdding(false); if (name) onChange(name); }} />
        </div>
      )}
    </>
  );
}
