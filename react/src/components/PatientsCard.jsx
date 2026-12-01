// The Patients tab: a card for each patient, with Client Details and Patient Details.
import { useState } from "react";
import { useData, clientOf, liveCards, pc } from "../store.jsx";
import { ageOf, longDateFmt, parseDate, showPhone } from "../lib/util.js";
import PatientForm from "./PatientForm.jsx";

export default function PatientsCard() {
  const { data, removeCard } = useData();
  const [ui, setUi] = useState({ open: null, edit: false, isNew: false, confirmDel: false });
  const cards = liveCards(data);
  return (
    <section className="patients listcard">
      <div className="loghead">
        <h2>Patients</h2>
        <div className="tools"><button className="ghost" onClick={() => setUi({ open: null, edit: false, isNew: true, confirmDel: false })}>+ Add patient</button></div>
      </div>
      <div>
        {ui.isNew && <div className="pcnew"><PatientForm card={null} onDone={() => setUi({ ...ui, isNew: false })} /></div>}
        {cards.length ? (
          <ul className="pclist">{cards.map(c => {
            const open = ui.open === c.id, cl = clientOf(data, c), age = ageOf(c.birthDate);
            const payer = c.payerSame ? `Client: ${c.person} (Self)` : cl && cl.name ? `Client: ${cl.name}${c.payerRel ? ` (${c.payerRel})` : ""}` : "";
            const sub = [age !== null ? `Age ${age}` : "", payer].filter(Boolean).join(" · ");
            return (
              <li key={c.id} className={`pcard${pc(c.person)}${open ? " open" : ""}`}>
                <button type="button" className="prow" aria-expanded={open}
                  onClick={() => setUi({ open: open && !ui.edit ? null : c.id, edit: false, isNew: false, confirmDel: false })}>
                  <span className="dot"></span><span className="pname"><b>{c.person}</b>{sub && <span className="hint">{sub}</span>}</span></button>
                {open && (ui.edit
                  ? <PatientForm card={c} onDone={() => setUi({ ...ui, edit: false })} />
                  : <CardDetails c={c} cl={cl} confirmDel={ui.confirmDel}
                      onEdit={() => setUi({ ...ui, edit: true })}
                      onDel={on => setUi({ ...ui, confirmDel: on })}
                      onRemove={() => { setUi({ open: null, edit: false, isNew: false, confirmDel: false }); removeCard(c.id); }} />)}
              </li>);
          })}</ul>
        ) : !ui.isNew && <p className="empty">No patients yet. Add a patient to start logging shifts for them.</p>}
      </div>
    </section>
  );
}

const Line = ({ label, value, children }) => value ? <div className="pcline"><span className="label">{label}</span><span>{children || value}</span></div> : null;
const Tel = ({ p }) => <a href={`tel:${p}`}>{showPhone(p)}</a>;
const Mail = ({ e }) => <a href={`mailto:${e}`}>{e}</a>;

function CardDetails({ c, cl, confirmDel, onEdit, onDel, onRemove }) {
  const client = c.payerSame ? { name: c.person, address: c.address, email: c.email, phone: c.phone } : cl || {};
  const any = client.name || client.address || client.email || client.phone || c.payerRel;
  return (
    <div className="pcdetails">
      <h3>Client Details</h3>
      {c.payerSame && <p className="hint">Same as the patient (pays for themselves).</p>}
      {any ? <>
        <Line label="Name" value={client.name} />
        <Line label="Relationship to patient" value={c.payerSame ? "Self" : c.payerRel} />
        <Line label="Address" value={client.address}><span className="pre">{client.address}</span></Line>
        <Line label="Phone" value={client.phone}><Tel p={client.phone} /></Line>
        <Line label="Email" value={client.email}><Mail e={client.email} /></Line>
      </> : <p className="hint">Not filled in yet.</p>}
      <h3>Patient Details</h3>
      <Line label="Name" value={c.person} />
      <Line label="Date of birth" value={c.birthDate}>{c.birthDate && `${longDateFmt.format(parseDate(c.birthDate))} (age ${ageOf(c.birthDate)})`}</Line>
      <Line label="Address" value={c.address}><span className="pre">{c.address}</span></Line>
      <Line label="Phone" value={c.phone}><Tel p={c.phone} /></Line>
      <Line label="Email" value={c.email}><Mail e={c.email} /></Line>
      <div className="pcline"><span className="label">Notes</span>{c.notes ? <span className="pre">{c.notes}</span> : <span className="hint">No notes.</span>}</div>
      <div className="formacts">
        <button type="button" className="btn" onClick={onEdit}>Edit</button>
        {confirmDel
          ? <span className="confirm">Remove {c.person} from your patients? Shifts already logged stay.
              <button type="button" className="link danger" onClick={onRemove}>Remove</button>
              <button type="button" className="link" onClick={() => onDel(false)}>Cancel</button></span>
          : <button type="button" className="link danger" onClick={() => onDel(true)}>Remove patient</button>}
      </div>
    </div>
  );
}
