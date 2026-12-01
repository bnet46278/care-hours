// The form for adding or editing a patient card: Patient Details, then Client Details (the person who pays).
import { useId, useState } from "react";
import { useData, clientOf, liveCards } from "../store.jsx";
import { useOnline } from "../online.jsx";
import { useUi } from "../ui.jsx";
import { ageOf, dateVal, emailOk, normPhone, parseDate, samePerson, showPhone, tidyName } from "../lib/util.js";

// "nested": shown inside another form (from a patient picker), so it can't be a <form> itself.
// onDone(name, notice): name is null when cancelled; notice is what happened online, to show on the Patients tab.
// Signed in, a card is saved like the classic app does: a patient already in Care Hours (same name, date of birth
// and phone) isn't added again (their client is asked to approve this caregiver), a client already in Care Hours
// (same email and phone) is linked, not added again, a rename reaches every caregiver on the card, someone else's
// card (or a payer's edit) saves straight to the database, and a new patient's client gets the shifts and an email.
export default function PatientForm({ card, onDone, nested = false }) {
  const { data, saveCard, renameLocal } = useData();
  const on = useOnline();
  const ui = useUi();
  const [busy, setBusy] = useState(false);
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

  async function submit(ev) {
    if (ev) ev.preventDefault();
    if (busy) return;
    const person = tidyName(f.person);
    if (!person) return setErr("Enter the patient's name.");
    if (person.length > 100) return setErr("Enter a name up to 100 characters.");
    if (!card || samePerson(person) !== samePerson(card.person)) {
      const other = c => !card || c.owner !== card.owner || c.id !== card.id;
      const hit = liveCards(data).find(c => other(c) && samePerson(c.person) === samePerson(person));
      if (hit) return setErr(`You already have a patient named ${hit.person}.`);
      const shared = data.memberCards.find(c => other(c) && samePerson(c.person) === samePerson(person));
      if (shared) return setErr(`${on.cardOwnerNames[shared.owner] || "Another caregiver"} already shares a card for ${shared.person} with you.`);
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
    if (!on.signedIn) { saveCard(card, c, cl); onDone(person, ""); return; }
    setBusy(true); setErr("");
    try {
      const r = await saveOnline(card, c, cl);
      if (r.error) { setErr(r.error); return; }
      onDone(person, r.notice || "");
    } finally { setBusy(false); }
  }

  async function saveOnline(prev, c, cl) {
    const theirs = prev ? !on.isMineCard(prev) : ui.readOnly;
    const prevEmail = prev ? String((clientOf(data, prev) || {}).email || "").toLowerCase() : null;
    if (!prev) {
      const asked = await on.requestPatient(c);
      if (asked === "requested" || asked === "already") {
        // The client also gets an email about it (when the "notify" Edge Function is set up).
        const mailed = asked === "requested" && await on.notifyEmail({ action: "request", person: c.person });
        await on.loadCardSharing();
        return { notice: asked === "requested"
          ? `${c.person} is already in Care Hours, so ${c.person}'s client has been asked to approve adding you. You'll see ${c.person} here once they do.`
            + (mailed && mailed.sent === "notice" ? " We emailed them too." : "")
          : `You've already asked to be added to ${c.person}. You'll see ${c.person} here once ${c.person}'s client approves.` };
      }
    }
    if (prev && c.person !== prev.person) {
      const e = await on.renamePatientOnline(prev, c.person);
      if (e) return { error: e };
      if (theirs) renameLocal(prev.person, c.person);
      await on.loadShares(); await on.loadSharedWithMe(); await on.loadCardSharing();
    }
    const client = await on.resolveClient(prev, cl, theirs);
    if (client.error) return { error: client.error };
    c.clientId = client.id;
    let notice = client.notice || "";
    if (theirs) {
      const e = await on.saveSharedEdit(prev, c);
      if (e) return { error: e };
      // A caregiver on the card who changed the client's email shares with the new client.
      if (!ui.readOnly) {
        const said = await on.sharePayerTo(c.person, String(cl.email || "").toLowerCase(), prevEmail);
        if (typeof said === "string") notice = [notice, said].filter(Boolean).join(" ");
      }
      return { notice };
    }
    saveCard(prev, c, { id: client.id });
    const email = client.id ? String(cl.email || "").toLowerCase() : "";
    if (!prev && email) {
      // A new patient's client gets this caregiver's shifts, and an email to set up their client account.
      notice = [notice, await on.inviteClient(c.person, email)].filter(Boolean).join(" ");
    } else {
      const said = await on.sharePayerTo(c.person, email, prevEmail);
      if (typeof said === "string") notice = [notice, said].filter(Boolean).join(" ");
    }
    return { notice };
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
      <div className="formacts"><button className="btn" type={nested ? "button" : "submit"} disabled={busy} onClick={nested ? () => submit() : undefined}>{busy ? "Saving…" : card ? "Save changes" : "Add patient"}</button>
        <button className="ghost" type="button" onClick={() => onDone(null)}>Cancel</button></div>
    </Box>
  );
}
