// Messages between caregivers and payers, and the Text button that opens the phone's Messages app.
// There's no Messages tab: a conversation opens from a patient's card (caregivers) or a caregiver's card (payers).
// Messages live only online: they need a connection to send, and new ones appear right away.
import { useEffect, useRef, useState } from "react";
import { useUi } from "../ui.jsx";
import { useOnline } from "../online.jsx";
import { useLook, cc } from "../look.jsx";
import { dayFmt, sameDay, shortFmt, showPhone, tFmt } from "../lib/util.js";

export const contactName = c => c.name || c.email;
// Opens the phone's own Messages app, addressed to this person.
const smsLink = (phone, body) => `sms:${phone}${body ? "?&body=" + encodeURIComponent(body) : ""}`;
const TextButton = ({ c }) => c && c.phone
  ? <a className="ghost textbtn" href={smsLink(c.phone)} aria-label={`Text ${contactName(c)} at ${showPhone(c.phone)}`}>Text</a> : null;
const unreadFrom = (on, id) => on.messages.filter(m => m.recipient === on.me.id && !m.read_at && (id === undefined || m.sender === id)).length;
export const unreadCount = on => (on.signedIn ? unreadFrom(on) : 0);
const threadWith = (on, id) => on.messages.filter(m => (m.sender === on.me.id && m.recipient === id) || (m.sender === id && m.recipient === on.me.id));

// One person's row on a card: the last message, how many are unread, Text, and Message to open the conversation.
export function MsgRow({ c, withName = false }) {
  const on = useOnline();
  const ui = useUi();
  const name = contactName(c);
  if (!c.id) return (
    <div className="cgmsg"><span className="who">{withName && <b>{name}</b>}
      <span className="preview">Hasn't signed in to Care Hours yet, so they can't get messages here.</span></span>
      <span className="sendbtns"><TextButton c={c} /></span></div>);
  const t = threadWith(on, c.id), last = t[t.length - 1], n = unreadFrom(on, c.id);
  const preview = last ? (last.sender === on.me.id ? "You: " : "") + last.body : `No messages with ${name} yet.`;
  const open = () => { ui.setChatWith(c.id); ui.fitView("msgs"); on.markRead(c.id); };
  return (
    <div className={`cgmsg${n ? " unread" : ""}`}><span className="who">{withName && <b>{name}</b>}
      <span className="preview">{preview}</span></span>
      <span className="sendbtns"><TextButton c={c} />
        <button type="button" className="btn" onClick={open} aria-label={n ? `Message ${name}, ${n} unread` : `Message ${name}`}>
          Message{n ? <> <span className="badge">{n}</span></> : null}</button></span>
    </div>);
}

const msgTime = iso => {
  const d = new Date(iso), now = new Date();
  return sameDay(d, now) ? tFmt.format(d) : shortFmt.format(d) + ", " + tFmt.format(d);
};

// The open conversation.
export default function Messages() {
  const ui = useUi();
  const on = useOnline();
  const look = useLook();
  const c = on.contacts.find(x => x.id === ui.chatWith);
  const [drafts, setDrafts] = useState({});
  const [st, setSt] = useState({ busy: false, err: "" });
  const threadRef = useRef(null);
  const list = c ? threadWith(on, c.id) : [];
  useEffect(() => { if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight; }, [list.length, c && c.id]);
  // New messages from this person are read as they arrive while the conversation is open.
  const unread = c ? unreadFrom(on, c.id) : 0;
  useEffect(() => { if (c && unread && document.visibilityState !== "hidden") on.markRead(c.id); }, [unread, c && c.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => { ui.setChatWith(null); ui.fitView(on.isPayer ? "ppeople" : "people"); };
  // That person is gone (no longer shares with you): back to the cards.
  useEffect(() => { if (!c && on.contacts.length) back(); });   // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return null;

  const draft = drafts[c.id] || "";
  // What each person is to you: the patients you share with them, or the patients they share with you.
  const role = (() => {
    if (c.role === "payer") {
      const pats = [...new Set(on.shares.filter(x => x.email === c.email).map(x => x.person))];
      return pats.length ? "Sees " + pats.join(", ") : "Payer";
    }
    const pats = c.id ? look.patientsOf(c.id) : [];
    return pats.length ? "Caring for " + pats.join(", ") : "Caregiver";
  })();
  const color = c.role === "caregiver" && c.id ? cc(c.id) : "";
  async function send(ev) {
    ev.preventDefault();
    const body = draft.trim();
    if (!body) return setSt({ busy: false, err: "Type a message first." });
    if (body.length > 2000) return setSt({ busy: false, err: "That's too long. Messages can be up to 2,000 characters." });
    setSt({ busy: true, err: "" });
    const err = await on.sendMessage(c.id, body);
    setSt({ busy: false, err });
    if (!err) setDrafts(d => ({ ...d, [c.id]: "" }));
  }
  const lastMine = [...list].reverse().find(m => m.sender === on.me.id);
  let lastDay = "";

  return (
    <section className="msgs listcard">
      <div className="chathead">
        <button type="button" className="link" onClick={back}>‹ {on.isPayer ? "Caregivers" : "Patients"}</button>
        <div className="rowline"><h2 className={color.trim()}>{color && <span className="dot"></span>}{contactName(c)}</h2></div>
        <p className="hint">{role}</p>
      </div>
      <div className="thread" ref={threadRef} aria-live="polite">
        {on.msgLoadErr ? <p className="err">{on.msgLoadErr}</p> : list.length ? list.map(m => {
          const day = dayFmt.format(new Date(m.created_at));
          const head = day !== lastDay ? <div className="msgday">{day}</div> : null;
          lastDay = day;
          const mine = m.sender === on.me.id;
          return <div key={m.id}>{head}<div className={`bubble ${mine ? "mine" : "theirs"}`}>
            <div className="body">{m.body}</div>
            <div className="meta">{msgTime(m.created_at)}{mine && m === lastMine && m.read_at ? " · Read" : ""}</div></div></div>;
        }) : <p className="empty">No messages with {contactName(c)} yet. Say hello, or send a note about a shift.</p>}
      </div>
      <form className="field compose" noValidate onSubmit={send}>
        <label className="label" htmlFor="msgBody">Message to {contactName(c)}</label>
        <textarea id="msgBody" rows={3} maxLength={2000} placeholder="Running a few minutes late…" value={draft}
          onChange={e => setDrafts(d => ({ ...d, [c.id]: e.target.value }))} />
        <div className="rowline"><span className="err" role="alert">{st.err}</span>
          <span className="sendbtns">{c.phone && <a className="ghost textbtn" href={smsLink(c.phone, draft.trim())} aria-label={`Send as a text to ${contactName(c)}`}>Text</a>}
            <button className="btn" type="submit" disabled={st.busy}>{st.busy ? "Sending…" : "Send"}</button></span></div>
        <p className="hint">{c.phone
          ? <><b>Send</b> keeps the message here in Care Hours. <b>Text</b> opens your phone's Messages app with it filled in; tap Send there. A text isn't saved here.</>
          : `To text ${contactName(c)} instead, they need to add their mobile number in Care Hours.`}</p>
      </form>
    </section>);
}

