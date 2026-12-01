// The Account Card: who you are (name, address, phone, the email you sign in with), and whether you use
// Care Hours as a caregiver or a client. Always the last card on the page.
import { useEffect, useRef, useState } from "react";
import { useData } from "../store.jsx";
import { useOnline } from "../online.jsx";
import { showPhone } from "../lib/util.js";

const roleLabel = r => r === "client" ? "Client" : r === "caregiver" ? "Caregiver" : "";

export default function AccountCard() {
  const on = useOnline();
  if (!on.configured || !on.signedIn) return null;
  // Rebuilt for each account, and when the saved details arrive.
  return <Account key={on.me.id + "|" + (on.profile.id ? "loaded" : "")} />;
}

function Account() {
  const on = useOnline();
  const { data } = useData();
  const role = on.profile.role || "";
  // Someone a caregiver added as a client, who hasn't picked yet: Client is picked for them, and their client
  // record fills in what they haven't.
  const invited = !role && on.myClientRecord();
  const pre = (k, ck) => on.profile[k] || (invited && invited[ck]) || "";
  const [f, setF] = useState(() => ({ name: pre("display_name", "name"), address: pre("address", "address"),
    phone: showPhone(pre("phone", "phone")), role: role || (invited ? "client" : "") }));
  const [ui, setUi] = useState({ busy: false, saved: false, err: "", confirm: false });
  const nameRef = useRef(null), phoneRef = useRef(null);
  useEffect(() => { if (!ui.saved) return; const t = setTimeout(() => setUi(v => ({ ...v, saved: false })), 2500); return () => clearTimeout(t); }, [ui.saved]);

  const unsynced = ["shifts", "sched", "pcards", "pclients"].reduce((n, k) => n + data[k].filter(x => x.dirty).length, 0);
  const confirmText = on.isPayer ? "Sign out of Care Hours on this device?" : unsynced
    ? `${unsynced} change${unsynced === 1 ? " hasn't" : "s haven't"} uploaded yet and will be lost if you sign out now.`
    : "Signing out removes your shifts from this device. They stay safe in your online account.";

  async function save(ev) {
    ev.preventDefault();
    setUi({ ...ui, busy: true, err: "" });
    const r = await on.saveAccount({ name: f.name.replace(/\s+/g, " ").trim().slice(0, 100), address: f.address.trim().slice(0, 500),
      phoneRaw: f.phone, role: role || f.role });
    setUi(v => ({ ...v, busy: false, err: r.error, saved: !!r.saved }));
    if (r.field === "phone") phoneRef.current?.focus();
    if (r.field === "name") nameRef.current?.focus();
  }
  const set = k => e => setF({ ...f, [k]: e.target.value });

  return (
    <section className="sync account">
      <div className="rowline"><h2>Your account</h2><button className="link" onClick={() => setUi({ ...ui, confirm: true })}>Sign out</button></div>
      {ui.confirm && <div className="confirm"><span>{confirmText}</span>
        <button className="link danger" onClick={() => { setUi({ ...ui, confirm: false }); on.signOut(); }}>Sign out</button>
        <button className="link" onClick={() => setUi({ ...ui, confirm: false })}>Stay signed in</button></div>}
      <p className="muted">Signed in as <b>{on.me.email}</b>{role ? ` · ${roleLabel(role)}` : ""}</p>
      {invited && <p className="ok-msg">A caregiver added you as a client in Care Hours. Check your details, then tap Save.</p>}
      <form className="field acctform" noValidate onSubmit={save}>
        {role
          // Picked and saved once: it stays.
          ? <div className="field"><span className="label">I use Care Hours as a</span><b>{roleLabel(role)}</b></div>
          : <fieldset className="rolepick"><legend className="label">I use Care Hours as a</legend>
            <div className="inline">{["caregiver", "client"].map(v => (
              <label className="checkline" key={v}><input type="radio" name="acctRole" value={v} checked={f.role === v}
                onChange={() => setF({ ...f, role: v })} /> {roleLabel(v)}</label>))}</div>
            <span className="hint">Caregivers clock in and out and plan a schedule. Clients see the hours their caregivers share, and edit their patients' cards. You can't change this after you save.</span>
          </fieldset>}
        <div className="field"><label className="label" htmlFor="dispName">Name</label>
          <input id="dispName" ref={nameRef} autoComplete="name" maxLength={100} placeholder={on.me.email} value={f.name} onChange={set("name")} />
          <span className="hint">What the people you share with see.</span></div>
        <div className="field"><label className="label" htmlFor="acctAddress">Address</label>
          <textarea id="acctAddress" rows={2} maxLength={500} autoComplete="street-address" value={f.address} onChange={set("address")} /></div>
        <div className="field"><label className="label" htmlFor="dispPhone">Phone</label>
          <input id="dispPhone" ref={phoneRef} type="tel" inputMode="tel" autoComplete="tel" placeholder="317-555-0123" value={f.phone} onChange={set("phone")} />
          <span className="hint">A mobile number lets the people you share with text you with the Text button.</span></div>
        <div className="field"><span className="label">Email</span><span>{on.me.email}</span>
          <span className="hint">The email you sign in with. It can't be changed here.</span></div>
        <div className="rowline"><button className="btn" type="submit" disabled={ui.busy}>{ui.busy ? "Saving…" : "Save"}</button>
          <span className="ok-msg">{ui.saved ? "Saved." : ""}</span></div>
        <div className="err" role="alert">{ui.err}</div>
      </form>
    </section>);
}
