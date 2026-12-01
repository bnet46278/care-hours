// Signed out: sign in with an emailed code. Signed in: whether everything is saved online, who sees each
// patient's shifts, holding each week until it's shared, and sharing a patient with a payer.
import { useState } from "react";
import { useData, mine, liveSched } from "../store.jsx";
import { useOnline } from "../online.jsx";
import { getLS, setLS, LS } from "../lib/storage.js";
import { addDays, dayFmt, dur, emailOk, samePerson, shortFmt, tFmt, weekStart } from "../lib/util.js";
import PatientSelect from "./PatientSelect.jsx";

export default function SyncCard() {
  const on = useOnline();
  if (!on.configured) return null;
  return on.signedIn ? <SyncAndSharing /> : <SignIn />;
}

function SignIn() {
  const on = useOnline();
  const [s, setS] = useState({ step: "email", email: "", code: "", busy: false, err: "", info: "" });
  async function send(ev, resend) {
    if (ev) ev.preventDefault();
    const email = s.email.trim().toLowerCase();
    if (!emailOk(email)) return setS({ ...s, email, err: "Enter your full email address, like name@example.com." });
    setS({ ...s, email, busy: true, err: "", info: "" });
    const err = await on.sendCode(email);
    if (err) return setS(v => ({ ...v, busy: false, err }));
    setS(v => ({ ...v, busy: false, step: "code", info: resend ? "A new code is on its way." : "" }));
  }
  async function verify(ev) {
    ev.preventDefault();
    const token = s.code.replace(/\D/g, "");
    if (token.length < 6) return setS({ ...s, err: "Enter the code from the email. It's at least 6 digits." });
    setS({ ...s, busy: true, err: "", info: "" });
    const err = await on.verifyCode(s.email, token);
    setS(v => ({ ...v, busy: false, err }));
  }
  if (s.step === "email") return (
    <section className="sync">
      <h2>Back up, sync and share</h2>
      <p className="muted">Sign in with your email to save your shifts online, use them on more than one device, and let the people who pay you see your hours.</p>
      <form className="field" noValidate onSubmit={send}>
        <label className="label" htmlFor="siEmail">Email</label>
        <div className="inline"><input id="siEmail" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com"
          value={s.email} onChange={e => setS({ ...s, email: e.target.value })} />
          <button className="btn" type="submit" disabled={s.busy}>{s.busy ? "Sending…" : "Email me a code"}</button></div>
      </form>
      <div className="err" role="alert">{s.err}</div>
      <p className="hint">No password needed. Already have someone's hours shared with you? Sign in with the email they shared with.</p>
    </section>);
  return (
    <section className="sync">
      <h2>Check your email</h2>
      <p className="muted">We sent a sign-in code to <b>{s.email}</b>. Enter it here. It can take a minute to arrive, so check your spam folder too.</p>
      <form className="field" noValidate onSubmit={verify}>
        <label className="label" htmlFor="siCode">Code</label>
        <div className="inline"><input id="siCode" className="code" inputMode="numeric" autoComplete="one-time-code" maxLength={10} placeholder="123456" autoFocus
          value={s.code} onChange={e => setS({ ...s, code: e.target.value })} />
          <button className="btn" type="submit" disabled={s.busy}>{s.busy ? "Checking…" : "Sign in"}</button></div>
      </form>
      <div className="err" role="alert">{s.err}</div>
      <div className="ok-msg">{s.info}</div>
      <div className="inline">
        <button className="link" onClick={() => send(null, true)}>Send a new code</button>
        <button className="link" onClick={() => setS({ step: "email", email: s.email, code: "", busy: false, err: "", info: "" })}>Use a different email</button>
      </div>
    </section>);
}

export function syncLine(on) {
  const pending = on.pending();
  const { state, msg, last } = on.sync;
  if (state === "syncing") return { cls: "wait", text: "Syncing…" };
  if (state === "bad") return { cls: "bad", text: msg };
  if (state === "wait") return { cls: "wait", text: msg + (pending ? ` (${pending} waiting)` : "") };
  if (pending) return { cls: "wait", text: `${pending} change${pending === 1 ? "" : "s"} waiting to upload` };
  return { cls: "ok", text: `All shifts saved online${last ? " · " + tFmt.format(new Date(last)) : ""}` };
}

function SyncAndSharing() {
  const on = useOnline();
  const [open, setOpen] = useState(() => getLS(LS.syncOpen) !== "0");
  const [ui, setUi] = useState({ person: "", email: "", err: "", ok: "", busy: false, confirm: null });
  const line = syncLine(on);
  const toggle = () => { setLS(LS.syncOpen, open ? "0" : "1"); setOpen(!open); };
  const key = x => samePerson(x.person) + "|" + x.email;
  const groups = new Map();
  for (const x of on.shares) {
    const k = samePerson(x.person);
    if (!groups.has(k)) groups.set(k, { person: x.person, items: [] });
    groups.get(k).items.push(x);
  }

  const { data } = useData();
  async function share(ev) {
    ev.preventDefault();
    const person = ui.person.trim(), email = ui.email.trim().toLowerCase();
    const fail = err => setUi({ ...ui, err, ok: "" });
    if (!person) return fail("Choose the patient whose shifts you want to share.");
    if (!emailOk(email)) return fail("Enter the payer's full email address, like name@example.com.");
    if (email === (on.me.email || "").toLowerCase()) return fail("That's your own email. Enter the email of the person who pays you.");
    const dup = on.shares.find(x => x.email === email && samePerson(x.person) === samePerson(person));
    if (dup) return fail(`${email} can already see ${dup.person}'s shifts.`);
    setUi({ ...ui, busy: true, err: "", ok: "" });
    const r = await on.addShare(person, email);
    if (r.error) return setUi(v => ({ ...v, busy: false, err: r.error }));
    // Warn when nothing is recorded for this patient yet (shares alone don't count).
    const known = [...mine(data), ...liveSched(data).filter(e => e.kind !== "off")].some(x => samePerson(x.person) === samePerson(person));
    setUi({ person: "", email: "", busy: false, err: "", confirm: null,
      ok: known ? `${email} can now see ${person}'s shifts.` : `Shared. You don't have any shifts for "${person}" yet; ${email} will see them as you log them.` });
  }
  async function unshare(x) {
    const err = await on.removeShare(x);
    setUi(v => ({ ...v, confirm: null, ok: "", err }));
  }

  return (
    <section className="sync">
      <button type="button" className="collapse" aria-expanded={open} onClick={toggle}><h2>Sync &amp; sharing</h2><span className="chev" aria-hidden="true"></span></button>
      <div className={`syncstate ${line.cls}`}><span className="dot"></span><span>{line.text}</span></div>
      <div className="syncbody" hidden={!open}>
        <div className="field">
          <span className="label">Who can see each patient's shifts</span>
          {on.shares.length ? [...groups.values()].sort((a, b) => a.person.localeCompare(b.person)).map(g => (
            <div className="field" key={samePerson(g.person)}><b>{g.person}</b><ul className="people">{g.items.map(x => (
              <li key={key(x)}><span>{x.email}</span>{ui.confirm === key(x)
                ? <span className="inline"><button className="link danger" onClick={() => unshare(x)}>Stop sharing</button>
                    <button className="link" onClick={() => setUi({ ...ui, confirm: null })}>Cancel</button></span>
                : <button className="link danger" onClick={() => setUi({ ...ui, confirm: key(x) })}>Remove</button>}</li>))}</ul></div>))
            : <p className="hint">Nobody yet. Share a patient with the person who pays for their care.</p>}
        </div>
        <HoldBox />
        <form className="field" noValidate onSubmit={share}>
          <span className="label">Share a patient</span>
          <div className="field"><label className="label" htmlFor="sharePerson">Patient</label>
            <PatientSelect id="sharePerson" value={ui.person} onChange={person => setUi(v => ({ ...v, person }))} /></div>
          <div className="field"><label className="label" htmlFor="shareEmail">Payer's email</label>
            <div className="inline"><input id="shareEmail" type="email" inputMode="email" placeholder="payer@example.com"
              value={ui.email} onChange={e => setUi({ ...ui, email: e.target.value })} />
              <button className="btn" type="submit" disabled={ui.busy}>Share</button></div></div>
          <div className="err" role="alert">{ui.err}</div>
          <div className="ok-msg">{ui.ok}</div>
          <p className="hint">They sign in to Care Hours with that email and see only that patient's shifts, including notes. They can't change anything, and you can remove them any time.</p>
        </form>
      </div>
    </section>);
}

// ---------- holding each week until it's shared ----------
// With "Hold each week" on, each patient's weeks are shared on their own, oldest first. Sharing only moves forward.
const lastDayBefore = d => dayFmt.format(addDays(d, -1));
const weekWords = (from, to) => `${shortFmt.format(from)} – ${shortFmt.format(addDays(to, -1))}`;

function HoldBox() {
  const on = useOnline();
  const { data } = useData();
  const [ui, setUi] = useState({ confirm: null, busy: false, err: "" });   // confirm: "off", or {person, to}
  const holding = !!on.profile.hold_weeks;
  const we = addDays(weekStart(new Date()), 7);
  const run = async p => { setUi({ confirm: null, busy: true, err: "" }); const err = await p; setUi({ confirm: null, busy: false, err }); };

  // The patients I share with someone, by name, in order.
  const seen = new Map();
  for (const x of on.shares) if (samePerson(x.person) && !seen.has(samePerson(x.person))) seen.set(samePerson(x.person), x.person);
  const pats = [...seen.values()].sort((a, b) => a.localeCompare(b));
  // Each week of a patient's not shared yet, oldest first, through this week (empty weeks too).
  function heldWeeks(person) {
    const thru = on.patientThrough(person) || weekStart(new Date());
    const out = [];
    for (let w = weekStart(thru); w < we; w = addDays(w, 7)) {
      const from = w < thru ? thru : w, to = addDays(w, 7);
      const ms = mine(data).filter(x => samePerson(x.person) === samePerson(person) && x.start >= +from && x.start < +to)
        .reduce((t, x) => t + ((x.end || Date.now()) - x.start), 0);
      out.push({ from, to, ms });
    }
    return out;
  }
  const conf = ui.confirm && ui.confirm !== "off" ? ui.confirm : null;

  return (
    <div className="field holdbox">
      <span className="label">Weekly sharing</span>
      <label className="checkline"><input type="checkbox" checked={holding} disabled={ui.busy}
        onChange={e => e.target.checked ? run(on.setHold(true)) : setUi({ ...ui, err: "", confirm: "off" })} /> Hold each week until I share it</label>
      {!holding && <p className="hint">Off: payers see your shifts as soon as you save them. Turn this on to keep the current week private until you're ready.</p>}
      {ui.confirm === "off" && <div className="confirm"><span>Turning this off shares all your shifts now, including this week. You can't take that back.</span>
        <button className="link danger" onClick={() => run(on.setHold(false))}>Turn off and share</button>
        <button className="link" onClick={() => setUi({ ...ui, confirm: null })}>Keep holding</button></div>}
      {holding && <>
        <p className="hint">{pats.length ? "Each patient's weeks are shared on their own, oldest week first. Payers see a week once you share it."
          : "When you share a patient with someone, their weeks show here to share."}</p>
        {pats.length > 0 && <ul className="holdlist">{pats.map(person => {
          const weeks = heldWeeks(person), thru = on.patientThrough(person);
          const said = thru && thru > new Date(0) ? `Shared through ${lastDayBefore(thru)}.` : "Nothing shared yet.";
          if (!weeks.length) return <li className="holdpat" key={person}><div className="holdhead"><b>{person}</b>
            <span className="hint">{said} Next week ({weekWords(we, addDays(we, 7))}) is held until you share it.</span></div></li>;
          return <li className="holdpat" key={person}><div className="holdhead"><b>{person}</b><span className="hint">{said}</span></div>
            <ul className="holdweeks">{weeks.map((w, n) => {
              const asking = conf && samePerson(conf.person) === samePerson(person) && +conf.to === +w.to;
              return <li className="holdweek" key={+w.from}><span className="holdrange">{weekWords(w.from, w.to)}{+w.to === +we ? " (this week)" : ""}</span>
                <span className="holdhours">{dur(w.ms)}</span>
                {n === 0 && <button type="button" className="btn" disabled={ui.busy} aria-label={`Share ${person}, ${weekWords(w.from, w.to)}`}
                  onClick={() => setUi({ ...ui, err: "", confirm: { person, to: w.to } })}>Share</button>}
                {asking && <div className="confirm"><span>Payers will see {person}'s shifts through {lastDayBefore(w.to)}. You can't take this back.</span>
                  <button className="link" autoFocus onClick={() => run(on.sharePatient(person, w.to))}>Share</button>
                  <button className="link" onClick={() => setUi({ ...ui, confirm: null })}>Cancel</button></div>}</li>;
            })}</ul></li>;
        })}</ul>}
      </>}
      <div className="err" role="alert">{ui.err}</div>
    </div>);
}
