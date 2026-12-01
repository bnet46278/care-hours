// What the app knows: shifts, the schedule, patient cards and clients. Every change is saved on this device.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { loadAll, saveAll, normShift, normSched, normCard, normClient, colorIndex, renameColor, LS } from "./lib/storage.js";
import { newId, samePerson, tidyName } from "./lib/util.js";

const DataCtx = createContext(null);
export const useData = () => useContext(DataCtx);

const bump = prev => Math.max(Date.now(), (prev || 0) + 1);
const upsert = (list, rec) => {
  const i = list.findIndex(x => x.id === rec.id);
  if (i < 0) return [...list, rec];
  const out = [...list]; out[i] = rec; return out;
};
const stamp = rec => ({ ...rec, updatedAt: bump(rec.updatedAt), dirty: true, failed: false });

// One card per patient name, with the same id on every device, so two phones never make two cards for "Mom".
export const cardId = name => "p-" + samePerson(name);
function freshCardId(pcards, name) {
  const o = pcards.find(x => x.id === cardId(name));
  return !o || o.deleted ? cardId(name) : "p-" + newId();
}

// ---------- derived lists ----------
export const liveCards = d => d.pcards.filter(c => !c.deleted).sort((a, b) => a.person.localeCompare(b.person));
export const mine = d => d.shifts.filter(s => !s.deleted);
export const liveSched = d => d.sched.filter(e => !e.deleted);
export const activeShift = d => mine(d).filter(s => !s.end).sort((a, b) => b.start - a.start)[0];
// The patient list (cards). Patients are picked from this list everywhere.
export const patientList = d => liveCards(d).map(c => c.person);
// Every patient name you've used (cards, schedule, shifts), for the Show picker and colors. The card's spelling wins.
export function patients(d) {
  const m = new Map();
  const named = [...liveSched(d).filter(e => e.kind !== "off").map(e => ({ person: e.person, at: e.updatedAt })),
    ...mine(d).map(s => ({ person: s.person, at: s.start })),
    ...liveCards(d).map(c => ({ person: c.person, at: Infinity }))].sort((a, b) => a.at - b.at);
  for (const x of named) if (samePerson(x.person)) m.set(samePerson(x.person), x.person.trim());
  return [...m.values()].sort((a, b) => a.localeCompare(b));
}
// "mom" typed again becomes "Mom" if that's how the patient already appears.
export const matchPatient = (d, name) => patients(d).find(p => samePerson(p) === samePerson(name)) || name;

// The client of a card: its client record, or (for a card made before clients were their own records) the payer details on it.
export function clientOf(d, c) {
  if (!c) return null;
  if (c.clientId) {
    const own = d.pclients.find(x => x.id === c.clientId && !x.deleted);
    if (own) return own;
  }
  if (c.payerSame) return { id: null, name: c.person, address: c.address, email: c.email, phone: c.phone, legacy: true };
  if (c.payerName || c.payerEmail || c.payerPhone || c.payerAddress)
    return { id: null, name: c.payerName, address: c.payerAddress, email: c.payerEmail, phone: c.payerPhone, legacy: true };
  return null;
}

// Every patient name already used on a shift or the schedule gets a card, so it stays in the list.
// A patient whose card was removed isn't brought back.
function withCards(d) {
  const have = new Set(d.pcards.map(c => samePerson(c.person)));
  const used = new Set([...mine(d), ...liveSched(d).filter(e => e.kind !== "off")].map(x => samePerson(x.person)).filter(Boolean));
  let pcards = d.pcards;
  for (const name of patients(d)) {
    const k = samePerson(name);
    if (!used.has(k) || have.has(k)) continue;
    // Made with the oldest possible time, so a card saved on another device always wins.
    pcards = [...pcards, normCard({ id: freshCardId(pcards, name), person: name, updatedAt: 1, dirty: true })];
    have.add(k);
  }
  return pcards === d.pcards ? d : { ...d, pcards };
}

export function DataProvider({ children }) {
  const [data, setData] = useState(() => withCards(loadAll()));
  useEffect(() => { saveAll(data); }, [data]);
  // Another tab of Care Hours (classic or React) changed something: load it here too.
  useEffect(() => {
    const keys = new Set([LS.shifts, LS.sched, LS.patients, LS.clients]);
    const onStorage = e => { if (keys.has(e.key)) setData(withCards(loadAll())); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const actions = useMemo(() => {
    const update = fn => setData(d => withCards(fn(d)));
    return {
      putShift: s => update(d => ({ ...d, shifts: upsert(d.shifts, stamp(normShift(s))) })),
      // Keep a marker so other devices learn about the delete, but drop the note.
      removeShift: id => update(d => {
        const s = d.shifts.find(x => x.id === id);
        return s ? { ...d, shifts: upsert(d.shifts, stamp({ ...s, deleted: true, note: "" })) } : d;
      }),
      putSched: e => update(d => ({ ...d, sched: upsert(d.sched, stamp(normSched(e))) })),
      removeSched: id => update(d => {
        const e = d.sched.find(x => x.id === id);
        return e ? { ...d, sched: upsert(d.sched, stamp({ ...e, deleted: true, note: "" })) } : d;
      }),
      // Keep a marker so other devices learn about the delete, but drop the details.
      removeCard: id => update(d => {
        const c = d.pcards.find(x => x.id === id);
        return c ? { ...d, pcards: upsert(d.pcards, stamp(normCard({ id: c.id, person: c.person, updatedAt: c.updatedAt, deleted: true }))) } : d;
      }),
      // Saves a patient card (new or edited) and its client. "cl" is the client's details, or null for none.
      // A rename carries the new name to the patient's shifts and schedule, and keeps their color.
      saveCard: (prev, c, cl) => update(d => {
        let { pclients, pcards, shifts, sched } = d;
        let clientId = null;
        if (cl && (cl.name || cl.address || cl.email || cl.phone)) {
          const cur = prev && prev.clientId ? pclients.find(x => x.id === prev.clientId) : null;
          clientId = cur ? cur.id : "c-" + newId();
          pclients = upsert(pclients, stamp(normClient({ ...(cur || {}), ...cl, id: clientId, updatedAt: cur ? cur.updatedAt : 0 })));
        }
        if (prev && prev.person !== c.person) {
          const k = samePerson(prev.person);
          const ren = x => samePerson(x.person) === k && x.kind !== "off" ? stamp({ ...x, person: c.person }) : x;
          shifts = shifts.map(ren); sched = sched.map(ren);
          renameColor(k, samePerson(c.person));
        }
        // A patient removed earlier and added again gets their old card back.
        const old = prev ? pcards.find(x => x.id === prev.id) : pcards.find(x => x.id === cardId(c.person) && x.deleted);
        const id = old ? old.id : freshCardId(pcards, c.person);
        pcards = upsert(pcards, stamp(normCard({ ...(old || {}), ...c, clientId, id, deleted: false, updatedAt: old ? old.updatedAt : 0 })));
        return { ...d, pclients, pcards, shifts, sched };
      }),
    };
  }, []);

  const value = useMemo(() => ({ data, ...actions }), [data, actions]);
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

// Patient color class: the same color for a patient everywhere on this device.
export const pc = name => { const i = colorIndex(samePerson(name)); return i < 0 ? "" : ` pc${i}`; };
// Hand out colors alphabetically the first time, so devices with the same people start out alike.
export const seedColors = d => [...patients(d)].sort((a, b) => a.localeCompare(b)).forEach(pc);
export { tidyName };
