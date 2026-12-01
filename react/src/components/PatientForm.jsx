// The form for adding or editing a patient card: Patient Details, then Client Details (the person who pays).
import { useId, useState } from "react";
import { useData, clientOf, liveCards } from "../store.jsx";
import { ageOf, dateVal, emailOk, normPhone, parseDate, samePerson, showPhone, tidyName } from "../lib/util.js";

// "nested": shown inside another form (from a patient picker), so it can't be a <form> itself.
export default function PatientForm({ card, onDone, nested = false }) {
  const { data, saveCard } = useData();
  const uid = useId();
  const cl0 = (card && !card.payerSame && clientOf(data, card)) || { name: "", address: "", email: "", phone: "" };
  const [f, setF] = useState(() => ({
    person: card?.person || "", birthDate: card?.birthDate || "", address: card?.address || "", phone: showPhone(card?.phone),
    email: card?.email || "", notes: card?.notes || "", payerSame: !!card?.payerSame, payerRel: card?.payerSame ? "" : card?.payerRel || "",
    clName: cl0.name, clAddress: cl0.address, clPhone: showPhone(cl0.phone), clEmail: cl0.email,
  }));
  const [err, setErr] = useState("");
  const set = k => e => setF(v => ({ ...v, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const age = ageOf(f.birthDate);
  // With "same details" checked, Client Details is hidden and holds the patient's own details.
  const same = f.payerSame;
  const id = k => `${uid}-${k}`;

  function submit(ev) {
    if (ev) ev.preventDefault();
    const person = tidyName(f.person);
    if (!person) return setErr("Enter the patient's name.");
    if (person.length > 100) return setErr("Enter a name up to 100 characters.");
    if (!card || samePerson(person) !== samePerson(card.person)) {
      const hit = liveCards(data).find(c => c !== card && samePerson(c.person) === samePerson(person));
      if (hit) return setErr(`You already have a patient named ${hit.person}.`);
    }
    const dob = f.birthDate.trim();
    if (dob && (!/^\d{4}-\d\d-\d\d$/.test(dob) || parseDate(dob) > new Date() || dob < "1900-01-01")) return setErr("Enter a date of birth that isn't in the future.");
    const c = { person, birthDate: dob || null, address: f.address.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim(),
      notes: f.notes.trim(), payerSame: same, payerRel: same ? "Self" : f.payerRel.trim() };
    const cl = same ? { name: person, address: c.address, email: c.email, phone: c.phone }
      : { name: tidyName(f.clName), address: f.clAddress.trim(), email: f.clEmail.trim().toLowerCase(), phone: f.clPhone.trim() };
    if (cl.email && !emailOk(cl.email)) return setErr("Enter the client's full email address, like name@example.com.");
    if (c.email && !emailOk(c.email)) return setErr("Enter the patient's full email address, like name@example.com.");
    for (const [o, label] of [[cl, "the client's"], [c, "the patient's"]]) {
      if (!o.phone) continue;
      const p = normPhone(o.phone);
      if (p === null) return setErr(`Enter ${label} phone number with its area code, like 317-555-0123.`);
      o.phone = p;
    }
    if (same) cl.phone = c.phone;
    saveCard(card, c, cl);
    onDone(person);
  }

  const input = (k, label, attrs = {}) => (
    <div className="field"><label className="label" htmlFor={id(k)}>{label}</label>
      <input id={id(k)} value={f[k]} onChange={set(k)} autoComplete="off" {...attrs} /></div>);
  const area = (k, label, rows = 2, placeholder = "") => (
    <div className="field"><label className="label" htmlFor={id(k)}>{label}</label>
      <textarea id={id(k)} rows={rows} placeholder={placeholder} value={f[k]} onChange={set(k)} /></div>);

  const Box = nested ? "div" : "form";
  const boxProps = nested ? { role: "group", "aria-label": "New patient" } : { noValidate: true, onSubmit: submit };
  return (
    <Box className="form pcform" {...boxProps}>
      <h3>{card ? `Edit ${card.person}` : "New patient"}</h3>
      <fieldset className="payer"><legend>Patient Details</legend>
        {input("person", "Name", { maxLength: 100, autoFocus: true })}
        <div className="field"><label className="label" htmlFor={id("birthDate")}>Date of birth</label>
          <div className="inline"><input type="date" id={id("birthDate")} value={f.birthDate} onChange={set("birthDate")} max={dateVal(new Date())} />
            <span className="hint">{age !== null ? `Age ${age}` : ""}</span></div></div>
        {area("address", "Address")}
        {input("phone", "Phone", { type: "tel", inputMode: "tel" })}
        {input("email", "Email", { type: "email", inputMode: "email" })}
        {area("notes", "Notes", 4, "Allergies, routines, who to call, door codes…")}
      </fieldset>
      <label className="checkline"><input type="checkbox" checked={same} onChange={set("payerSame")} /> The patient is the client (same details)</label>
      <fieldset className="payer" hidden={same}><legend>Client Details</legend>
        {input("clName", "Name", { maxLength: 100 })}
        {input("payerRel", "Relationship to patient", { placeholder: "Daughter, son, spouse…" })}
        {area("clAddress", "Address")}
        {input("clPhone", "Phone", { type: "tel", inputMode: "tel" })}
        {input("clEmail", "Email", { type: "email", inputMode: "email" })}
      </fieldset>
      <div className="err" role="alert">{err}</div>
      <div className="formacts"><button className="btn" type={nested ? "button" : "submit"} onClick={nested ? () => submit() : undefined}>{card ? "Save changes" : "Add patient"}</button>
        <button className="ghost" type="button" onClick={() => onDone(null)}>Cancel</button></div>
    </Box>
  );
}
