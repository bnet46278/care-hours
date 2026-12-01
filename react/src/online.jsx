// Everything online: signing in, syncing shifts, the schedule, patients and clients with the database, sharing
// patients with payers, what's shared with you, caregivers on a card, requests, and messages.
// Same database and rules as the classic app (js/storage.js, js/sharing.js, js/patients.js, js/messages.js, js/account.js).
import { createContext, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { createClient } from "@supabase/supabase-js";
import CFG from "./config.js";
import { useData, clientOf, mine, liveSched } from "./store.jsx";
import { getLS, setLS, LS } from "./lib/storage.js";
import { addDays, emailOk, normPhone, samePerson, weekStart, newId } from "./lib/util.js";
import {
  shiftToRow, shiftFromRow, schedToRow, schedFromRow, cardToRow, cardFromRow, clientToRow, clientFromRow,
  missingTable, isNetworkError, fetchAll,
} from "./lib/rows.js";

export const configured = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
// The same storage key as the classic app, so both versions on one site share a sign-in.
export const sb = configured ? createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "care-hours-auth" },
}) : null;

const OnlineCtx = createContext(null);
export const useOnline = () => useContext(OnlineCtx);

const start = () => ({
  me: null,                       // {id, email}
  sync: { state: "off", last: null, msg: "" },   // off | syncing | ok | wait | bad
  profile: { display_name: "" },
  shares: [],                     // [{email, person}]: who sees which of my patients
  myWeeks: {},                    // holding weeks: patient (samePerson) -> how far I've shared them (a Date)
  weeksTable: true,               // false: the database is older than setup.sql version 11
  nameSavedNow: null,             // the name saved during this sign-in, if any
  // shared with me (payers)
  sharedPairs: [],                // [{owner, person}] exactly as shared
  caregiverNames: {},             // owner id -> {name, email, sharedThrough}
  cgWeeks: {},                    // caregiver id -> {patient -> how far they've shared that patient}
  sharedAll: [],                  // every shift shared with me, each with .owner
  sharedSched: [],                // schedule entries shared with me, each with .owner
  sharedLoadedAt: null,
  sharedErr: "",
  // patient cards
  sharedCards: [],                // cards shared with me as a payer (I can edit them), each with .owner
  cardMembers: {},                // "owner|id" -> emails of the caregivers added to that card
  cardOwnerNames: {},             // owner id -> name of the caregiver who set up a card I can see
  patientRequests: [],            // requests to be added to a patient: mine, and ones I approve as the client
  // messages
  contacts: [],                   // [{id|null, email, name, phone, role: "payer"|"caregiver"}]
  messages: [],                   // [{id, sender, recipient, body, created_at, read_at}], oldest first
  msgLoadErr: "",
});

// The same patient is often shared by several caregivers: combine them by name.
export function sharedPatientsOf(o) {
  const cgName = id => (o.caregiverNames[id] && o.caregiverNames[id].name) || "A caregiver";
  const byPatient = new Map();
  for (const r of o.sharedPairs) {
    const k = samePerson(r.person);
    if (!byPatient.has(k)) byPatient.set(k, { key: k, person: r.person, caregivers: [] });
    const g = byPatient.get(k);
    if (!g.caregivers.includes(r.owner)) g.caregivers.push(r.owner);
  }
  const out = [...byPatient.values()].sort((a, b) => a.person.localeCompare(b.person));
  for (const g of out) g.caregivers.sort((a, b) => cgName(a).localeCompare(cgName(b)));
  return out;
}

export function OnlineProvider({ children }) {
  const data = useData();
  const { getData, apply, reset } = data;
  // One store for all of this, read through a ref so async work always sees what's current.
  const ref = useRef(null);
  if (!ref.current) ref.current = start();
  const [version, bumpVersion] = useReducer(x => x + 1, 0);
  const set = patch => { ref.current = { ...ref.current, ...(typeof patch === "function" ? patch(ref.current) : patch) }; bumpVersion(); };
  const S = () => ref.current;
  const noTable = useRef(new Set());   // tables this database doesn't have; their records stay on this device
  const pushState = useRef({ pushing: false, again: false, retry: null });
  const msgChannel = useRef(null);

  const api = useMemo(() => {
    const setSync = (state, msg = "") => set(o => ({ sync: { state, msg, last: state === "ok" ? Date.now() : o.sync.last } }));

    // ================= syncing =================
    // Clients go before patients, because a patient card points to its client.
    const STORES = [
      { table: "shifts", key: "shifts", toRow: (x, me) => shiftToRow(x, me.id), fromRow: shiftFromRow },
      { table: "schedule", key: "sched", toRow: (x, me) => schedToRow(x, me.id), fromRow: schedFromRow },
      { table: "clients", key: "pclients", conflict: "id", toRow: (x, me) => clientToRow(x, me.id), fromRow: clientFromRow },
      { table: "patients", key: "pcards", fromRow: cardFromRow,
        toRow: (x, me) => cardToRow(x, me.id, clientOf(getData(), x), !noTable.current.has("clients")) },
    ];
    const live = st => !noTable.current.has(st.table);
    const pending = () => STORES.filter(live).reduce((n, st) => n + getData()[st.key].filter(x => x.dirty && !x.failed).length, 0);

    // Another device added the same client (email and phone) before this one could: use that client instead.
    async function relinkDuplicateClient(x) {
      const { data: rows, error } = await sb.rpc("find_client", { the_email: x.email, the_phone: x.phone });
      if (error || !rows || !rows.length) {
        apply(d => ({ ...d, pclients: d.pclients.map(y => y.id === x.id ? { ...y, failed: true } : y) }));
        return;
      }
      const found = rows[0];
      const now = Date.now();
      apply(d => ({
        ...d,
        sharedClients: { ...d.sharedClients, [found.id]: { ...clientFromRow(found), updatedAt: now } },
        pcards: d.pcards.map(c => c.clientId === x.id ? { ...c, clientId: found.id, updatedAt: Math.max(now, c.updatedAt + 1), dirty: true, failed: false } : c),
        pclients: d.pclients.filter(y => y.id !== x.id),
      }));
    }

    async function push() {
      const me = S().me, p = pushState.current;
      if (!sb || !me) return;
      if (p.pushing) { p.again = true; return; }
      p.pushing = true;
      try {
        do {
          p.again = false;
          for (const st of STORES) {
            if (!live(st)) continue;
            const batch = getData()[st.key].filter(x => x.dirty && !x.failed);
            if (!batch.length) continue;
            setSync("syncing");
            const sent = new Map(batch.map(x => [x.id, x.updatedAt]));
            const failed = new Map();
            const onConflict = st.conflict || "owner,id";
            const { error } = await sb.from(st.table).upsert(batch.map(x => st.toRow(x, me)), { onConflict });
            if (missingTable(error)) { noTable.current.add(st.table); continue; }
            // A database before version 8: patient cards have no client column yet.
            if (error && /client_id/.test(error.message || "")) { noTable.current.add("clients"); p.again = true; continue; }
            if (error && isNetworkError(error)) throw error;
            if (error) {
              // One bad record shouldn't block the rest: try them one at a time.
              for (const x of batch) {
                const r = await sb.from(st.table).upsert([st.toRow(x, me)], { onConflict });
                if (r.error && isNetworkError(r.error)) throw r.error;
                // The same client (email and phone) was added elsewhere in the meantime: link to that one instead.
                if (r.error && r.error.code === "23505" && st.table === "clients") { sent.delete(x.id); await relinkDuplicateClient(x); p.again = true; continue; }
                if (r.error) { failed.set(x.id, x.updatedAt); sent.delete(x.id); }
              }
            }
            // Only what hasn't changed again since it was sent counts as saved.
            apply(d => ({ ...d, [st.key]: d[st.key].map(y =>
              sent.get(y.id) === y.updatedAt ? { ...y, dirty: false } : failed.get(y.id) === y.updatedAt ? { ...y, failed: true } : y) }));
          }
        } while (p.again);
        const bad = STORES.some(st => live(st) && getData()[st.key].some(x => x.failed));
        setSync(bad ? "bad" : "ok", bad ? "Some changes couldn't be saved online. Edit them to try again." : "");
      } catch (e) {
        setSync("wait", "You're offline. Changes are saved on this device and will upload when you're back online.");
        clearTimeout(p.retry); p.retry = setTimeout(push, 30000);
      } finally {
        p.pushing = false;
        if (p.again) push();
      }
    }

    async function pull() {
      const me = S().me;
      if (!sb || !me) return;
      try {
        setSync("syncing");
        const got = {};
        for (const st of STORES) {
          try { got[st.key] = await fetchAll(() => sb.from(st.table).select("*").eq("owner", me.id).order("id")); }
          catch (e) { if (missingTable(e)) { noTable.current.add(st.table); continue; } throw e; }
          noTable.current.delete(st.table);
        }
        apply(d => {
          const out = { ...d };
          for (const st of STORES) {
            if (!got[st.key]) continue;
            const byId = new Map(d[st.key].map(x => [x.id, x]));
            const seen = new Set();
            for (const r of got[st.key]) {
              const rem = st.fromRow(r); seen.add(rem.id);
              const loc = byId.get(rem.id);
              if (!loc || !loc.dirty || rem.updatedAt > loc.updatedAt) byId.set(rem.id, rem);
            }
            // A synced record that isn't online any more belongs to another account; drop it.
            for (const [id, x] of byId) if (!seen.has(id) && !x.dirty) byId.delete(id);
            out[st.key] = [...byId.values()];
          }
          return out;
        });
        setLS(LS.owner, me.id);
        set(o => ({ sync: { ...o.sync, last: Date.now() } }));
        await push();
        if (!pending()) setSync("ok");
      } catch (e) {
        setSync("wait", "Can't reach the online database right now. Your shifts are safe on this device.");
      }
    }

    // ================= profile and shares =================
    async function loadShares() {
      const me = S().me;
      if (!sb || !me) return false;
      const [s, p, w] = await Promise.all([
        sb.from("shares").select("viewer_email, person").eq("owner", me.id).order("created_at"),
        sb.from("profiles").select("*").eq("id", me.id).maybeSingle(),
        sb.from("shared_weeks").select("person, shared_through").eq("owner", me.id),
      ]);
      const patch = {};
      if (!s.error) patch.shares = s.data.map(r => ({ email: r.viewer_email, person: r.person }));
      if (!w.error) { patch.weeksTable = true; patch.myWeeks = {}; for (const r of w.data) patch.myWeeks[samePerson(r.person)] = new Date(r.shared_through); }
      else if (missingTable(w.error)) { patch.weeksTable = false; patch.myWeeks = {}; }
      if (!p.error) {
        patch.profile = p.data || { display_name: "", email: "", phone: "" };
        if (S().nameSavedNow !== null) patch.profile.display_name = S().nameSavedNow;   // a name saved while this was loading wins
      }
      set(patch);
      return !p.error;
    }

    async function loadSharedWithMe() {
      const me = S().me;
      if (!sb || !me) return;
      const { data: rows, error } = await sb.from("shares").select("owner, person").eq("viewer_email", (me.email || "").toLowerCase()).neq("owner", me.id);
      if (error) return;
      const sharedPairs = rows.map(r => ({ owner: r.owner, person: r.person.trim() }));
      const ids = [...new Set(rows.map(r => r.owner))];
      const caregiverNames = {}, cgWeeks = {};
      if (ids.length) {
        const [pr, sw] = await Promise.all([sb.from("profiles").select("*").in("id", ids),
          sb.from("shared_weeks").select("owner, person, shared_through").in("owner", ids)]);
        if (!sw.error) for (const r of sw.data) (cgWeeks[r.owner] = cgWeeks[r.owner] || {})[samePerson(r.person)] = new Date(r.shared_through);
        if (!pr.error) for (const p of pr.data) caregiverNames[p.id] = {
          name: p.display_name || p.email || "A caregiver", email: p.email || "",
          // Holding weeks: payers see this caregiver's shifts only before this time.
          sharedThrough: p.hold_weeks ? (p.shared_through ? new Date(p.shared_through) : new Date(0)) : null,
        };
      }
      set({ sharedPairs, caregiverNames, cgWeeks });
      await loadSharedShifts();
    }

    async function loadSharedShifts() {
      const pairs = S().sharedPairs;
      const ids = [...new Set(pairs.map(r => r.owner))];
      if (!sb || !ids.length) { set({ sharedAll: [], sharedSched: [], sharedErr: "" }); return; }
      try {
        const rows = await fetchAll(() => sb.from("shifts").select("*").in("owner", ids).eq("deleted", false).order("id"));
        // The database only returns shared patients; this double-checks each shift against its share.
        const allowed = new Set(pairs.map(r => r.owner + "|" + samePerson(r.person)));
        const sharedAll = rows.map(r => ({ ...shiftFromRow(r), owner: r.owner })).filter(x => allowed.has(x.owner + "|" + samePerson(x.person)));
        const srows = await fetchAll(() => sb.from("schedule").select("*").in("owner", ids).eq("deleted", false).order("id"));
        const sharedSched = srows.map(r => ({ ...schedFromRow(r), owner: r.owner }))
          .filter(x => x.kind === "off" ? ids.includes(x.owner) : allowed.has(x.owner + "|" + samePerson(x.person)));
        set({ sharedAll, sharedSched, sharedLoadedAt: Date.now(), sharedErr: "" });
      } catch (e) {
        set({ sharedErr: "Couldn't load the latest hours. Check your connection and tap Refresh." });
      }
    }
    async function refreshShared() { await loadSharedShifts(); await loadCardSharing(); }

    // ================= patient cards shared between people =================
    async function loadCardSharing() {
      const me = S().me;
      if (!sb || !me) return;
      try {
        const cardOwnerNames = { ...S().cardOwnerNames };
        const owners = await sb.rpc("patient_card_owners");
        if (!owners.error) for (const r of owners.data) cardOwnerNames[r.owner] = r.name;
        let mem = [];
        try { mem = await fetchAll(() => sb.from("patient_members").select("*").order("id")); }
        catch (e) { if (!missingTable(e)) throw e; }   // an older database: no shared cards yet
        const cardMembers = {};
        for (const m of mem) (cardMembers[m.owner + "|" + m.id] = cardMembers[m.owner + "|" + m.id] || []).push(m.member_email);
        for (const k in cardMembers) cardMembers[k].sort();
        const myEmail = (me.email || "").toLowerCase();
        const onCard = new Set(mem.filter(m => m.member_email === myEmail).map(m => m.owner + "|" + m.id));
        let rows = [];
        try { rows = await fetchAll(() => sb.from("patients").select("*").neq("owner", me.id).eq("deleted", false).order("id")); }
        catch (e) { if (!missingTable(e)) throw e; }
        const cards = rows.map(r => ({ ...cardFromRow(r), owner: r.owner }));
        const memberCards = cards.filter(c => onCard.has(c.owner + "|" + c.id));
        const sharedCards = cards.filter(c => !onCard.has(c.owner + "|" + c.id));
        // Clients of those cards, and requests to be added to a patient (version 8).
        let sharedClients = null, patientRequests = S().patientRequests;
        try {
          const cl = await fetchAll(() => sb.from("clients").select("*").neq("owner", me.id).order("id"));
          sharedClients = {};
          for (const r of cl) sharedClients[r.id] = clientFromRow(r);
          patientRequests = await fetchAll(() => sb.from("patient_requests").select("*").order("created_at"));
        } catch (e) { if (!missingTable(e)) throw e; }
        set({ cardOwnerNames, cardMembers, sharedCards, patientRequests });
        apply(d => ({ ...d, memberCards, sharedClients: sharedClients || d.sharedClients, waitCards: false }));
        autoSharePayers();
      } catch (e) {
        // Offline: keep what's already loaded.
        apply(d => d.waitCards ? { ...d, waitCards: false } : d);
      }
    }

    // A caregiver added to someone else's card shares their shifts for that patient with the card's client,
    // once per card (if they later remove that share under Sync & sharing, it isn't added back).
    async function autoSharePayers() {
      const me = S().me;
      if (!sb || !me) return;
      let done = [];
      try { done = JSON.parse(getLS(LS.autoShared) || "[]"); } catch (e) {}
      for (const c of getData().memberCards) {
        const k = me.id + "|" + c.owner + "|" + c.id;
        if (done.includes(k)) continue;
        if (!(await sharePayerTo(c.person, clientEmailOf(c), null))) continue;   // try again next time
        done.push(k);
        setLS(LS.autoShared, JSON.stringify(done));
      }
    }
    const clientEmailOf = c => String((clientOf(getData(), c) || {}).email || "").trim().toLowerCase();

    // The client of a card gets this caregiver's shifts for the patient. Returns false when it couldn't (offline),
    // and a line to show when a share was added.
    async function sharePayerTo(person, email, prevEmail) {
      const me = S().me;
      if (!sb || !me || payerMode()) return false;
      email = String(email || "").trim().toLowerCase();
      if (!emailOk(email) || email === (me.email || "").toLowerCase()) return true;   // nothing to share
      if (prevEmail !== null && prevEmail !== undefined && String(prevEmail).toLowerCase() === email) return true;
      if (S().shares.some(x => x.email === email && samePerson(x.person) === samePerson(person))) return true;
      const { error } = await sb.from("shares").insert({ owner: me.id, viewer_email: email, person });
      if (error) return false;   // offline: they can share by hand under Sync & sharing
      set(o => ({ shares: [...o.shares, { email, person }] }));
      loadContacts();
      return `${person}'s client, ${email}, can now see your shifts for ${person}.`;
    }

    // ================= signing in and out =================
    async function onSignedIn(session) {
      const u = session.user;
      if (S().me && S().me.id === u.id) return;
      set({ me: { id: u.id, email: u.email || "" } });
      apply(d => ({ ...d, waitCards: true }));
      await pull();
      const profileLoaded = await loadShares();
      // Make sure people you share with see a name, defaulting to your email. Never touch the name here.
      if (profileLoaded && S().profile.email !== u.email) await sb.from("profiles").upsert({ id: u.id, email: u.email });
      await loadSharedWithMe();
      await loadCardSharing();
      startMessaging();
    }
    function onSignedOut() {
      stopMessaging();
      ref.current = start();
      bumpVersion();
    }
    async function sendCode(email) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
      if (!error) return "";
      return /rate|too many|seconds/i.test(error.message) ? "Too many codes requested. Wait a minute, then try again."
        : /not authorized/i.test(error.message) ? "This app can't email that address yet. Ask the person who set up Care Hours to finish the email setup."
        : "The code couldn't be sent. Check the address and your connection, then try again.";
    }
    async function verifyCode(email, token) {
      let { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
      if (error) { const r2 = await sb.auth.verifyOtp({ email, token, type: "signup" }); if (!r2.error) error = null; }
      // On success, onAuthStateChange takes over.
      return error ? "That code didn't work. It may have expired or been mistyped. Check it, or send a new code." : "";
    }
    async function signOut() {
      await sb.auth.signOut().catch(() => {});
      // The shifts stay safe in the online account; remove them from this device.
      reset();
      setLS(LS.owner, null);
      onSignedOut();
    }

    // ================= sharing patients =================
    async function addShare(person, email) {
      const me = S().me;
      const { error } = await sb.from("shares").insert({ owner: me.id, viewer_email: email, person });
      if (error) return { error: "Sharing didn't save. Check your connection and try again." };
      set(o => ({ shares: [...o.shares, { email, person }] }));
      loadContacts();
      return {};
    }
    async function removeShare(x) {
      const me = S().me;
      const { error } = await sb.from("shares").delete().eq("owner", me.id).eq("viewer_email", x.email).eq("person", x.person);
      if (error) return "That person wasn't removed. Check your connection and try again.";
      set(o => ({ shares: o.shares.filter(y => !(y.email === x.email && y.person === x.person)) }));
      loadContacts();
      return "";
    }

    // ---------- holding each week until it's shared ----------
    const later = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
    const sharedThroughOf = () => (S().profile.shared_through ? new Date(S().profile.shared_through) : null);
    const patientThrough = person => later(sharedThroughOf(), S().myWeeks[samePerson(person)] || null);
    async function saveHold(fields) {
      const me = S().me;
      const { error } = await sb.from("profiles").upsert({ id: me.id, email: me.email, ...fields });
      if (error) return /hold_weeks|shared_through/i.test(error.message || "") ? "Holding weeks needs the latest setup.sql. Run it in Supabase, then try again."
        : /unshared/i.test(error.message || "") ? "That week is already shared."
        : "That didn't save. Check your connection and try again.";
      set(o => ({ profile: { ...o.profile, ...fields } }));
      return "";
    }
    function setHold(on) {
      const ws = weekStart(new Date()), we = addDays(ws, 7), old = sharedThroughOf();
      // First time on: hold this week. Back on after being off: this week was already visible, so hold from next week.
      if (on) return saveHold({ hold_weeks: true, shared_through: later(old, old ? we : ws).toISOString() });
      return saveHold({ hold_weeks: false, shared_through: later(old, we).toISOString() });
    }
    // Shares one patient through the end of a week (and every week before it).
    async function sharePatient(person, to) {
      const me = S().me, key = samePerson(person), thru = later(patientThrough(person), to);
      const { error } = await sb.from("shared_weeks").upsert({ owner: me.id, person: key, shared_through: thru.toISOString() });
      if (error) {
        if (missingTable(error)) set({ weeksTable: false });
        return missingTable(error) ? "Sharing each patient's weeks needs the latest setup.sql (version 11). Run it in Supabase, then try again."
          : /unshared/i.test(error.message || "") ? "That week is already shared."
          : "That didn't save. Check your connection and try again.";
      }
      set(o => ({ myWeeks: { ...o.myWeeks, [key]: thru } }));
      return "";
    }

    // ================= the Account Card =================
    // The client record that's you: one you made, or one a caregiver made with your email (and phone).
    function myClientRecord() {
      const em = (S().me && S().me.email || "").toLowerCase(), d = getData();
      return d.pclients.find(x => !x.deleted && x.email === em) || Object.values(d.sharedClients).find(x => !x.deleted && x.email === em) || null;
    }
    // Makes your client record match your Account Card. Returns { id } or { error }.
    async function ensureMyClient(profile) {
      const me = S().me, em = (me.email || "").toLowerCase();
      const d = { name: profile.display_name || em, address: profile.address || "", email: em, phone: profile.phone || "" };
      const own = getData().pclients.find(x => !x.deleted && x.email === em);
      if (own) { data.putClient({ ...own, ...d }); return { id: own.id }; }
      const { data: found, error } = await sb.from("clients").select("*").eq("email", em);
      if (error && !missingTable(error)) return { error: "Check your connection and try again." };
      const rows = (found || []).filter(r => !r.deleted);
      const hit = rows.find(r => r.phone === d.phone) || rows[0];
      if (hit) {
        // A caregiver already added you as a client: that record is yours too, so keep it up to date.
        const { error: e2 } = await sb.from("clients").update({ name: d.name, address: d.address, phone: d.phone, updated_at: new Date().toISOString() }).eq("id", hit.id);
        if (e2) return { error: e2.code === "23505" ? "Another client in Care Hours already has your email and phone." : "Check your connection and try again." };
        apply(x => ({ ...x, sharedClients: { ...x.sharedClients, [hit.id]: { ...clientFromRow(hit), ...d, updatedAt: Date.now() } } }));
        return { id: hit.id };
      }
      const id = "c-" + newId();
      data.putClient({ id, ...d, updatedAt: 0 });
      return { id };
    }
    // Saves name, address, phone and (once) caregiver or client. Returns an error message, or "".
    async function saveAccount({ name, address, phoneRaw, role }) {
      const me = S().me, profile = S().profile;
      const phone = normPhone(phoneRaw);
      if (phone === null) return { error: "Enter a phone number with its area code, like 317-555-0123.", field: "phone" };
      if (role === "client" && !name) return { error: "Enter your name. Your caregivers see it on your patients' cards.", field: "name" };
      // Address and role are sent only when they're filled in or the database already has them (version 9),
      // so an older database still saves a name and phone.
      const row = { id: me.id, email: me.email, display_name: name, phone };
      if (address || "address" in profile) row.address = address;
      if (role || "role" in profile) row.role = role;
      let { error } = await sb.from("profiles").upsert(row);
      if (error && /address|role/i.test(error.message || "")) return { error: "Saving your address, and whether you're a caregiver or a client, needs the latest setup.sql. Run it in Supabase, then try again." };
      // A database set up before version 4 of setup.sql has no phone column: save the name anyway.
      if (error && /phone/i.test(error.message || "")) {
        if (phone) return { error: "Saving a mobile number needs the latest setup.sql. Run it in Supabase, then try again." };
        ({ error } = await sb.from("profiles").upsert({ id: me.id, email: me.email, display_name: name }));
      }
      if (error) return { error: "That didn't save. Check your connection and try again." };
      const wasPayer = payerMode();
      set(o => ({ profile: { ...o.profile, ...row }, nameSavedNow: name }));
      let err = "";
      if (role === "client") {
        const cl = await ensureMyClient({ ...S().profile });
        if (cl.error) err = "Your details saved, but your client record didn't. " + cl.error;
      }
      if (payerMode() && !wasPayer) refreshShared();
      return { error: err, saved: true };
    }

    // Asks the "notify" Edge Function to send an email. Null when it couldn't (offline, or the function isn't set up).
    async function notifyEmail(body) {
      if (!sb || !S().me || !sb.functions) return null;
      try {
        const { data: out, error } = await sb.functions.invoke("notify", { body });
        return error ? null : out;
      } catch (e) { return null; }
    }
    // Shares the patient with their client, then emails the client to set up their account. Returns what happened.
    async function inviteClient(person, email) {
      const me = S().me;
      if (!email || email === (me.email || "").toLowerCase()) return "";
      const shared = await sharePayerTo(person, email, null);
      if (!shared || !S().shares.some(x => x.email === email && samePerson(x.person) === samePerson(person)))
        return `We couldn't email ${email} yet. Check your connection, then share ${person} with them under Sync & sharing.`;
      const r = await notifyEmail({ action: "invite", email, person });
      const said = typeof shared === "string" ? shared + " " : "";
      if (r && r.sent === "invite") return said + `We emailed ${email} an invitation to set up their client account.`;
      if (r && r.sent === "notice") return said + `${email} already uses Care Hours, so we emailed them that you added ${person}.`;
      if (r && r.registered) return said + `${email} already uses Care Hours and will see ${person} the next time they sign in.`;
      return said + `We couldn't email ${email}. Ask them to sign in to Care Hours with that email to set up their client account.`;
    }

    // ================= saving a patient card online =================
    // Works out which client record a card points to, after the client details were filled in. "theirs" is true
    // for someone else's card (or a payer's edit), whose new client is added online. Returns { id, notice } or { error }.
    async function resolveClient(prev, cl, theirs) {
      const me = S().me, d = getData();
      const empty = !cl.name && !cl.address && !cl.email && !cl.phone;
      const cur = prev && prev.clientId ? (d.pclients.find(x => x.id === prev.clientId) || d.sharedClients[prev.clientId]) : null;
      if (empty) return { id: null };
      const sameKey = cur && cur.email === cl.email && cur.phone === cl.phone;
      if (!sameKey && cl.email && cl.phone && sb && me) {
        const { data: rows, error } = await sb.rpc("find_client", { the_email: cl.email, the_phone: cl.phone });
        if (!error && rows && rows.length && (!cur || rows[0].id !== cur.id)) {
          const found = rows[0];
          if (!d.pclients.some(x => x.id === found.id)) apply(x => ({ ...x, sharedClients: { ...x.sharedClients, [found.id]: { ...clientFromRow(found), updatedAt: Date.now() } } }));
          return { id: found.id, notice: `${found.name || found.email} is already a client in Care Hours, so this patient is linked to that client.` };
        }
      }
      if (cur) {
        const mineClient = d.pclients.find(x => x.id === cur.id);
        if (mineClient) { data.putClient({ ...mineClient, ...cl }); return { id: cur.id }; }
        // Someone else's client: change it online.
        if (!sb) return { error: "That didn't save. Check your connection and try again." };
        const { error } = await sb.from("clients").update({ name: cl.name, address: cl.address, email: cl.email, phone: cl.phone, updated_at: new Date().toISOString() }).eq("id", cur.id);
        if (error) return { error: error.code === "23505" ? "Another client already has that email and phone." : "That didn't save. Check your connection and try again." };
        apply(x => ({ ...x, sharedClients: { ...x.sharedClients, [cur.id]: { ...cur, ...cl } } }));
        return { id: cur.id };
      }
      const id = "c-" + newId();
      if (theirs) {
        if (!sb || !me) return { error: "That didn't save. Check your connection and try again." };
        const { error } = await sb.from("clients").insert({ owner: me.id, id, name: cl.name, address: cl.address, email: cl.email, phone: cl.phone });
        if (error) return { error: "That didn't save. Check your connection and try again." };
        apply(x => ({ ...x, sharedClients: { ...x.sharedClients, [id]: { id, ...cl, updatedAt: Date.now(), deleted: false } } }));
        return { id };
      }
      data.putClient({ id, ...cl, updatedAt: 0 });
      return { id };
    }
    // Asks to be added to a patient who's already in Care Hours. "requested", "already" or "none".
    async function requestPatient(c) {
      if (!sb || !S().me || !c.birthDate || !c.phone) return "none";
      const { data: out, error } = await sb.rpc("request_patient", { the_person: c.person, the_birth: c.birthDate, the_phone: c.phone });
      return error ? "none" : out;   // offline or an older database: add the patient
    }
    // Gives a patient a new name everywhere online (the card, and the shifts, schedule and shares of every caregiver
    // on it). Signed out, there's nothing to do online. Answers an error message or "".
    async function renamePatientOnline(c, nm) {
      const me = S().me;
      if (!sb || !me) return "";
      const { error } = await sb.rpc("rename_patient", { the_owner: c.owner || me.id, the_id: c.id, the_old: c.person, the_new: nm });
      if (!error) return "";
      return isNetworkError(error) ? "That didn't save. Check your connection and try again."
        : error.code === "PGRST202" ? "Changing a patient's name needs the latest database setup. Run setup.sql in Supabase (version 10), then try again."
        : error.code === "23505" ? `A caregiver on this card already has another patient named ${nm}.`
        : "You can't change this patient's name. You may no longer have access to this patient.";
    }
    // Payers, and caregivers on someone else's card, save straight to the online database.
    async function saveSharedEdit(prev, c) {
      const row = cardToRow({ ...prev, ...c, updatedAt: Date.now() }, prev.owner, clientOf(getData(), { ...prev, ...c }), !noTable.current.has("clients"));
      delete row.owner; delete row.id; delete row.person; delete row.deleted;
      const { error } = await sb.from("patients").update(row).eq("owner", prev.owner).eq("id", prev.id);
      if (error) return isNetworkError(error) ? "That didn't save. Check your connection and try again." : "That didn't save. You may no longer have access to this patient.";
      await loadCardSharing();
      return "";
    }
    // Your own card has to be online before someone can be added to it.
    async function addCaregiver(c, email) {
      const me = S().me;
      if (!c.owner) {
        await push();
        const saved = getData().pcards.find(x => x.id === c.id);
        if (saved && saved.dirty) return "That didn't save. Check your connection and try again.";
      }
      const { error } = await sb.from("patient_members").insert({ owner: c.owner || me.id, id: c.id, member_email: email });
      if (error) return missingTable(error) ? "Adding caregivers to a card needs the latest setup.sql. Run it in Supabase, then try again."
        : /duplicate/i.test(error.message || "") ? `${email} is already on this card.`
        : "That didn't save. Check your connection and try again.";
      await loadCardSharing();
      return "";
    }
    async function removeCaregiver(c, email) {
      const me = S().me;
      const { error } = await sb.from("patient_members").delete().eq("owner", c.owner || me.id).eq("id", c.id).eq("member_email", email);
      await loadCardSharing();
      return error ? "That caregiver wasn't removed. Check your connection and try again." : "";
    }
    async function leaveCard(c) {
      const me = S().me;
      const { error } = await sb.from("patient_members").delete().eq("owner", c.owner).eq("id", c.id).eq("member_email", (me.email || "").toLowerCase());
      if (error) return "You weren't removed. Check your connection and try again.";
      await loadCardSharing();
      return "";
    }
    async function answerRequest(r, approve) {
      const { error } = approve
        ? await sb.rpc("approve_patient_request", { the_owner: r.owner, the_id: r.id, the_requester: r.requester })
        : await sb.from("patient_requests").delete().eq("owner", r.owner).eq("id", r.id).eq("requester", r.requester);
      await loadCardSharing();
      return error ? "That didn't go through. Check your connection and try again."
        : approve ? `${r.requester_name || r.requester_email} can now see and edit the card and log shifts.` : "";
    }

    // ================= messages =================
    async function loadContacts() {
      const me = S().me;
      if (!sb || !me) return;
      const { data: rows, error } = await sb.rpc("my_contacts");
      if (error) return;   // an older database without messages
      const name = c => c.name || c.email;
      set({ contacts: rows.map(r => ({ id: r.id || null, email: r.email, name: r.display_name || "", phone: r.phone || "", role: r.role }))
        .sort((a, b) => name(a).localeCompare(name(b))) });
    }
    async function loadMessages() {
      if (!sb || !S().me || !S().contacts.length) return;
      try {
        const messages = (await fetchAll(() => sb.from("messages").select("*").order("created_at")))
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
        set({ messages, msgLoadErr: "" });
      } catch (e) {
        set({ msgLoadErr: "Couldn't load messages. Check your connection." });
      }
    }
    async function refreshMessaging() { await loadContacts(); await loadMessages(); }
    // Live updates while the app is open.
    function startMessaging() {
      stopMessaging();
      const me = S().me;
      if (!sb || !me) return;
      try {
        msgChannel.current = sb.channel("messages-" + me.id)
          .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => refreshMessaging())
          .subscribe();
      } catch (e) { msgChannel.current = null; }
      refreshMessaging();
    }
    function stopMessaging() {
      if (msgChannel.current && sb) sb.removeChannel(msgChannel.current).catch(() => {});
      msgChannel.current = null;
    }
    async function markRead(id) {
      const me = S().me;
      if (!S().messages.some(m => m.recipient === me.id && m.sender === id && !m.read_at)) return;
      const at = new Date().toISOString();
      const { error } = await sb.from("messages").update({ read_at: at }).eq("recipient", me.id).eq("sender", id).is("read_at", null);
      if (!error) set(o => ({ messages: o.messages.map(m => m.recipient === me.id && m.sender === id && !m.read_at ? { ...m, read_at: at } : m) }));
    }
    async function sendMessage(to, body) {
      const { error } = await sb.from("messages").insert({ recipient: to, body });
      if (error) return navigator.onLine === false || /fetch/i.test(error.message || "")
        ? "Not sent. You're offline. Your message is still here; try again when you're connected."
        : "Not sent. Check your connection and try again.";
      await loadMessages();
      return "";
    }

    // ================= who's using the app =================
    // A payer is someone who picked Client on the Account Card. Someone who hasn't picked yet is a payer when they
    // have shared patients and record no shifts of their own; picking Caregiver always gives the time clock.
    function payerMode() {
      const o = S(), d = getData();
      return !!o.me && (o.profile.role === "client" ||
        (o.profile.role !== "caregiver" && o.sharedPairs.length > 0 && mine(d).length === 0 && liveSched(d).length === 0));
    }

    return {
      push, pull, sendCode, verifyCode, signOut, onSignedIn, onSignedOut, pending,
      addShare, removeShare, setHold, sharePatient, patientThrough, sharePayerTo, inviteClient, notifyEmail,
      saveAccount, myClientRecord, refreshShared, loadSharedWithMe, loadShares, loadCardSharing,
      resolveClient, requestPatient, renamePatientOnline, saveSharedEdit, addCaregiver, removeCaregiver, leaveCard, answerRequest,
      refreshMessaging, markRead, sendMessage, payerMode, isMineCard: c => !c.owner || (S().me && c.owner === S().me.id),
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sign-in state from Supabase (also after the page opens from the sign-in link).
  useEffect(() => {
    if (!sb) return;
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      // Run outside the auth callback so Supabase calls inside it don't wait on each other.
      setTimeout(() => { if (session && session.user) api.onSignedIn(session); else if (event === "SIGNED_OUT") api.onSignedOut(); }, 0);
    });
    const online = () => api.pull();
    const visible = () => {
      if (document.visibilityState !== "visible" || !S().me) return;
      api.pull(); api.loadCardSharing(); api.refreshMessaging();
      if (S().sharedPairs.length) api.refreshShared();
    };
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", visible);
    // Now and then, so new requests and messages show while the app is open.
    const t = setInterval(() => { if (S().me && document.visibilityState === "visible") { api.loadCardSharing(); api.refreshMessaging(); } }, 60000);
    return () => { sub.subscription.unsubscribe(); window.removeEventListener("online", online); document.removeEventListener("visibilitychange", visible); clearInterval(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Every change saved on this device uploads too, when signed in.
  const me = ref.current.me;
  useEffect(() => {
    if (!me) return;
    if (data.data.shifts.some(x => x.dirty && !x.failed) || data.data.sched.some(x => x.dirty && !x.failed)
      || data.data.pcards.some(x => x.dirty && !x.failed) || data.data.pclients.some(x => x.dirty && !x.failed)) api.push();
  }, [data.data, me, api]);

  const value = useMemo(() => {
    const o = ref.current;
    return { ...o, ...api, configured, signedIn: !!o.me, sharedPatients: sharedPatientsOf(o), isPayer: api.payerMode() };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, data.data, api]);
  return <OnlineCtx.Provider value={value}>{children}</OnlineCtx.Provider>;
}
