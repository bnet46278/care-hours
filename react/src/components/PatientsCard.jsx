// The Patients tab (caregivers) and the Caregivers tab (payers).
// Caregivers see their own patient cards, the cards other caregivers added them to, and the cards of patients
// they're the client of. Payers see each caregiver who shares with them, and the cards of those patients.
// Each card has Client Details and Patient Details, its caregivers, and conversations about the patient.
import { useState } from "react";
import { useData, clientOf, liveCards, pc } from "../store.jsx";
import { useUi } from "../ui.jsx";
import { useOnline } from "../online.jsx";
import { useLook, cc } from "../look.jsx";
import { ageOf, emailOk, longDateFmt, parseDate, samePerson, shortFmt, showPhone } from "../lib/util.js";
import PatientForm from "./PatientForm.jsx";
import { MsgRow } from "./Messages.jsx";

const closed = { open: null, edit: false, isNew: false, confirmDel: false };

export default function PatientsCard() {
  const { data, removeCard } = useData();
  const ui = useUi();
  const on = useOnline();
  const look = useLook();
  const [st, setSt] = useState({ ...closed, notice: "", openCg: null });
  const ro = ui.readOnly;
  const isMine = c => on.isMineCard(c);
  const cardKey = c => (c.owner || "me") + "|" + c.id;
  const done = (name, notice) => setSt(v => ({ ...v, edit: false, isNew: false, notice: notice || "" }));

  // One card row: tap to open its details.
  const row = (c, asPayer) => {
    const k = cardKey(c), open = st.open === k;
    const cl = clientOf(data, c), age = ageOf(c.birthDate);
    const payer = c.payerSame ? `Client: ${c.person} (Self)` : cl && cl.name ? `Client: ${cl.name}${c.payerRel ? ` (${c.payerRel})` : ""}` : "";
    const theirs = !isMine(c);
    const ownerName = id => on.cardOwnerNames[id] || look.cgName(id);
    const dup = !theirs && !asPayer && data.memberCards.find(m => samePerson(m.person) === samePerson(c.person));
    const sub = [age !== null ? `Age ${age}` : "", payer, theirs ? `${ownerName(c.owner)}'s card` : "",
      theirs && !asPayer ? "shared with you" : "", dup ? `also on ${ownerName(dup.owner)}'s card` : ""].filter(Boolean).join(" · ");
    // Patient color for caregivers, caregiver color for payers.
    const color = ro ? look.tint(c) : pc(c.person);
    return (
      <li key={k} className={`pcard${color}${open ? " open" : ""}`}>
        <button type="button" className="prow" aria-expanded={open}
          onClick={() => setSt(v => ({ ...v, ...closed, open: open && !v.edit ? null : k, notice: "" }))}>
          <span className="dot"></span><span className="pname"><b>{c.person}</b>{sub && <span className="hint">{sub}</span>}</span></button>
        {open && (st.edit
          ? <PatientForm card={c} onDone={(name, notice) => setSt(v => ({ ...v, edit: false, notice: name ? notice || "" : v.notice }))} />
          : <CardDetails c={c} cl={cl} asPayer={asPayer} mine={isMine(c)} confirmDel={st.confirmDel}
              onEdit={() => setSt(v => ({ ...v, edit: true }))}
              onDel={on => setSt(v => ({ ...v, confirmDel: on }))}
              onRemove={() => { setSt(v => ({ ...v, ...closed })); removeCard(c.id); }}
              onClosed={() => setSt(v => ({ ...v, ...closed }))} />)}
      </li>);
  };

  if (ro) return <CaregiversList st={st} setSt={setSt} row={row} />;

  const cards = [...liveCards(data), ...data.memberCards, ...on.sharedCards]
    .sort((a, b) => a.person.localeCompare(b.person) || (isMine(a) ? -1 : isMine(b) ? 1 : 0));
  return (
    <section className="patients listcard">
      <div className="loghead">
        <h2>Patients</h2>
        <div className="tools"><button className="ghost" onClick={() => setSt(v => ({ ...v, ...closed, isNew: true, notice: "" }))}>+ Add patient</button></div>
      </div>
      <div>
        <Requests onNotice={notice => setSt(v => ({ ...v, notice }))} />
        {st.notice && <p className="ok-msg">{st.notice}</p>}
        {st.isNew && <div className="pcnew"><PatientForm card={null} onDone={done} /></div>}
        {cards.length ? <ul className="pclist">{cards.map(c => row(c, on.sharedCards.includes(c)))}</ul>
          : !st.isNew && <p className="empty">No patients yet. Add a patient to start logging shifts for them.</p>}
      </div>
    </section>
  );
}

// ---------- payers: the Caregivers tab ----------
// Each caregiver who shares with the payer, with their contact details and the cards of the patients they care for.
function CaregiversList({ st, setSt, row }) {
  const { data } = useData();
  const on = useOnline();
  const look = useLook();
  const ids = look.sharedCaregivers;   // all of them: the caregiver picker isn't on this tab
  const openId = ids.length === 1 ? ids[0] : st.openCg;
  // One card per patient: the caregiver's own card if they set one up, otherwise any card for that patient.
  const cardsOf = id => look.patientsOf(id).map(person => {
    const same = [...on.sharedCards, ...liveCards(data)].filter(c => samePerson(c.person) === samePerson(person));
    return { person, card: same.find(c => c.owner === id) || same[0] || null };
  });
  return (
    <section className="patients listcard">
      <div className="loghead"><h2>Caregivers</h2></div>
      <div>
        <Requests onNotice={notice => setSt(v => ({ ...v, notice }))} />
        {st.notice && <p className="ok-msg">{st.notice}</p>}
        {ids.length ? <ul className="pclist">{ids.map(id => {
          const open = id === openId, info = on.caregiverNames[id] || {}, contact = on.contacts.find(c => c.id === id) || {};
          const email = info.email || contact.email || "", phone = contact.phone || "";
          const pats = cardsOf(id), cards = pats.filter(p => p.card), noCard = pats.filter(p => !p.card);
          return (
            <li key={id} className={`pcard cgcard${cc(id)}${open ? " open" : ""}`}>
              <button type="button" className="prow" aria-expanded={open}
                onClick={() => setSt(v => ({ ...v, ...closed, openCg: openId === id ? null : id, notice: "" }))}>
                <span className="dot"></span><span className="pname"><b>{look.cgName(id)}</b>
                  {pats.length > 0 && <span className="hint">Caring for {pats.map(p => p.person).join(", ")}</span>}</span></button>
              {open && <div className="pcdetails cgdetails">
                <h3>Caregiver Details</h3>
                <Line label="Name" value={look.cgName(id)} />
                <Line label="Phone" value={phone}><Tel p={phone} /></Line>
                <Line label="Email" value={email}><Mail e={email} /></Line>
                {on.contacts.length > 0 && contact.id && <><h3>Messages</h3><MsgRow c={contact} /></>}
                <h3>Patients</h3>
                {cards.length > 0 && <ul className="pclist">{cards.map(p => row(p.card, true))}</ul>}
                {noCard.length > 0 && <p className="hint">{noCard.map(p => `${look.cgName(id)} hasn't set up a card for ${p.person} yet.`).join(" ")}</p>}
                {cards.length > 0 && <p className="hint">Open a patient to see or edit their card. The caregivers see your changes.</p>}
              </div>}
            </li>);
        })}</ul> : <p className="empty">No caregivers share with you yet.</p>}
      </div>
    </section>);
}

const Line = ({ label, value, children }) => value ? <div className="pcline"><span className="label">{label}</span><span>{children || value}</span></div> : null;
const Tel = ({ p }) => <a href={`tel:${p}`}>{showPhone(p)}</a>;
const Mail = ({ e }) => <a href={`mailto:${e}`}>{e}</a>;

function CardDetails({ c, cl, asPayer, mine, confirmDel, onEdit, onDel, onRemove, onClosed }) {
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
      <PatientMessages c={c} />
      <CardCaregivers c={c} asPayer={asPayer} onClosed={onClosed} />
      <div className="formacts">
        <button type="button" className="btn" onClick={onEdit}>Edit</button>
        {asPayer || !mine ? null : confirmDel
          ? <span className="confirm">Remove {c.person} from your patients? Shifts already logged stay.
              <button type="button" className="link danger" onClick={onRemove}>Remove</button>
              <button type="button" className="link" onClick={() => onDel(false)}>Cancel</button></span>
          : <button type="button" className="link danger" onClick={() => onDel(true)}>Remove patient</button>}
      </div>
    </div>
  );
}

// ---------- caregivers on a card ----------
// The caregiver who set up the card, a caregiver on it, or its payer can add caregivers.
// The one who set it up, or the payer, can remove them; an added caregiver can leave.
function CardCaregivers({ c, asPayer, onClosed }) {
  const on = useOnline();
  const look = useLook();
  const { data } = useData();
  const [ui, setUi] = useState({ email: "", err: "", ok: "", busy: false, confirm: null, leave: false });
  if (!on.configured) return null;
  const mineCard = on.isMineCard(c);
  if (!on.signedIn) return mineCard ? <><h3>Caregivers</h3><p className="hint">Sign in under Sync &amp; sharing to add the other caregivers for {c.person} to this card.</p></> : null;
  const members = on.cardMembers[(c.owner || on.me.id) + "|" + c.id] || [];
  const myEmail = (on.me.email || "").toLowerCase();
  const canRemove = mineCard || asPayer, onCard = !mineCard && !asPayer;
  const ownerName = id => on.cardOwnerNames[id] || look.cgName(id);
  const dup = mineCard && data.memberCards.find(m => samePerson(m.person) === samePerson(c.person));

  async function add(ev) {
    ev.preventDefault();
    const email = ui.email.trim().toLowerCase();
    const fail = err => setUi(v => ({ ...v, err, ok: "", busy: false }));
    if (!emailOk(email)) return fail("Enter the caregiver's full email address, like name@example.com.");
    if (email === myEmail) return fail("That's your own email.");
    if (members.includes(email)) return fail(`${email} is already on this card.`);
    setUi(v => ({ ...v, busy: true, err: "", ok: "" }));
    const err = await on.addCaregiver(c, email);
    if (err) return fail(err);
    setUi(v => ({ ...v, busy: false, email: "", ok: `${email} can now see and edit ${c.person}'s card.` }));
  }
  async function remove(email) {
    const err = await on.removeCaregiver(c, email);
    setUi(v => ({ ...v, confirm: null, err, ok: "" }));
  }
  async function leave() {
    const err = await on.leaveCard(c);
    if (err) return setUi(v => ({ ...v, leave: false, err }));
    onClosed();
  }

  return <>
    <h3>Caregivers</h3>
    <ul className="people">
      <li><span>{mineCard ? "You" : ownerName(c.owner)}</span><span className="hint">set up this card</span></li>
      {members.map(e => {
        const you = e === myEmail;
        return <li key={e}><span>{you ? "You" : e}</span>{!canRemove || you ? null : ui.confirm === e
          ? <span className="inline"><button type="button" className="link danger" onClick={() => remove(e)}>Remove</button>
              <button type="button" className="link" onClick={() => setUi({ ...ui, confirm: null })}>Cancel</button></span>
          : <button type="button" className="link danger" onClick={() => setUi({ ...ui, confirm: e })}>Remove</button>}</li>;
      })}
    </ul>
    {dup && <p className="hint">{ownerName(dup.owner)} also added you to their card for {dup.person}. To keep just one card, remove yours; your shifts for {c.person} stay.</p>}
    <form className="field" noValidate onSubmit={add}>
      <label className="label" htmlFor={`inv-${c.id}`}>Add a caregiver</label>
      <div className="inline"><input id={`inv-${c.id}`} type="email" inputMode="email" autoComplete="off" placeholder="caregiver@example.com"
        value={ui.email} onChange={e => setUi({ ...ui, email: e.target.value })} />
        <button className="ghost" type="submit" disabled={ui.busy}>Add</button></div>
      <p className="hint">They sign in to Care Hours with that email. They can see and edit this card and log shifts for {c.person}.
        {asPayer ? "" : ` ${c.person}'s payer and the caregivers on this card can add caregivers too.`}</p>
    </form>
    {onCard && (ui.leave
      ? <p className="confirm">Leave {ownerName(c.owner)}'s card for {c.person}? You won't see it any more. Shifts you logged stay.
          <button type="button" className="link danger" onClick={leave}>Leave</button>
          <button type="button" className="link" onClick={() => setUi({ ...ui, leave: false })}>Cancel</button></p>
      : <button type="button" className="link danger" onClick={() => setUi({ ...ui, leave: true })}>Leave this card</button>)}
    <div className="err" role="alert">{ui.err}</div>
    <div className="ok-msg">{ui.ok}</div>
  </>;
}

// Caregivers: the conversations about this patient, with the people who see the patient.
function PatientMessages({ c }) {
  const on = useOnline();
  const look = useLook();
  if (!on.signedIn || !on.contacts.length || on.isPayer) return null;
  const p = samePerson(c.person);
  const people = on.contacts.filter(x => x.role === "payer"
    ? on.shares.some(s => s.email === x.email && samePerson(s.person) === p)
    : !!x.id && look.patientsOf(x.id).some(n => samePerson(n) === p));
  if (!people.length) return null;
  return <><h3>Messages</h3><div className="cgmsgs">{people.map(x => <MsgRow key={x.id || x.email} c={x} withName />)}</div></>;
}

// ---------- requests to be added to a patient ----------
// Yours (waiting for the client) and ones waiting for you to approve as the client.
function Requests({ onNotice }) {
  const { data } = useData();
  const on = useOnline();
  if (!on.signedIn || !on.patientRequests.length) return null;
  const mineReq = on.patientRequests.filter(r => r.requester === on.me.id);
  const forMe = on.patientRequests.filter(r => r.requester !== on.me.id);
  const when = r => shortFmt.format(new Date(r.created_at));
  const key = r => r.owner + "|" + r.id + "|" + r.requester;
  const answer = async (r, yes) => onNotice(await on.answerRequest(r, yes));
  return (
    <div className="pcrequests">
      {forMe.length > 0 && <><h3>Waiting for your approval</h3><ul>{forMe.map(r => {
        const card = [...on.sharedCards, ...data.memberCards, ...liveCards(data)].find(c => (c.owner || on.me.id) === r.owner && c.id === r.id);
        const who = r.requester_name ? `${r.requester_name} (${r.requester_email})` : r.requester_email;
        return <li key={key(r)}><span><b>{who}</b> asked to be added as a caregiver for {card ? card.person : r.person} · {when(r)}</span>
          <span className="inline"><button type="button" className="btn" onClick={() => answer(r, true)}>Approve</button>
            <button type="button" className="link danger" onClick={() => answer(r, false)}>Decline</button></span></li>;
      })}</ul></>}
      {mineReq.length > 0 && <><h3>Waiting for the client to approve</h3><ul>{mineReq.map(r =>
        <li key={key(r)}><span>{r.person} · asked {when(r)}</span>
          <button type="button" className="link" onClick={() => answer(r, false)}>Cancel request</button></li>)}</ul></>}
    </div>);
}
