// Saving on this device. Uses the same keys and record shapes as the classic app, so both versions
// opened from the same site see the same shifts, schedule and patients.

export const LS = {
  shifts: "care-hours-shifts-v1",
  sched: "care-hours-schedule-v1",
  patients: "care-hours-patients-v1",
  clients: "care-hours-clients-v1",
  colors: "care-hours-patient-colors",
  range: "care-hours-range",
  show: "care-hours-show",            // "shifts", "sched" or "both"
  listOpen: "care-hours-list-open",
  schedOpen: "care-hours-sched-open",
  patientsOpen: "care-hours-patients-open",
};

export function getLS(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
export function setLS(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }

const t = v => String(v ?? "");

export function normShift(s) {
  return { id: String(s.id), start: s.start, end: s.end ?? null, person: s.person || "", note: s.note || "",
    updatedAt: s.updatedAt || s.end || s.start, deleted: !!s.deleted, dirty: s.dirty !== false, failed: !!s.failed };
}
export function normSched(e) {
  return { id: String(e.id), kind: e.kind, person: e.person || "", days: Array.isArray(e.days) ? e.days.map(Number) : [],
    onDate: e.onDate, untilDate: e.untilDate || null, startTime: e.startTime || null, endTime: e.endTime || null,
    note: e.note || "", updatedAt: e.updatedAt || Date.now(), deleted: !!e.deleted, dirty: e.dirty !== false, failed: !!e.failed };
}
export function normCard(c) {
  return { id: String(c.id), person: t(c.person).replace(/\s+/g, " ").trim(), birthDate: /^\d{4}-\d\d-\d\d$/.test(c.birthDate || "") ? c.birthDate : null,
    address: t(c.address), email: t(c.email), phone: t(c.phone), notes: t(c.notes),
    payerSame: !!c.payerSame, payerName: t(c.payerName), payerAddress: t(c.payerAddress), payerEmail: t(c.payerEmail),
    payerPhone: t(c.payerPhone), payerRel: t(c.payerRel), clientId: c.clientId ? String(c.clientId) : null,
    updatedAt: c.updatedAt || Date.now(), deleted: !!c.deleted, dirty: c.dirty !== false, failed: !!c.failed };
}
export function normClient(c) {
  return { id: String(c.id), name: t(c.name).replace(/\s+/g, " ").trim(), address: t(c.address), email: t(c.email).trim().toLowerCase(),
    phone: t(c.phone).trim(), updatedAt: c.updatedAt || Date.now(), deleted: !!c.deleted, dirty: c.dirty !== false, failed: !!c.failed };
}

function readLS(key, ok, norm) {
  let v = [];
  try { v = JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) {}
  return Array.isArray(v) ? v.filter(x => x && x.id && ok(x)).map(norm) : [];
}
export function loadAll() {
  return {
    shifts: readLS(LS.shifts, x => typeof x.start === "number", normShift),
    sched: readLS(LS.sched, x => ["weekly", "once", "off"].includes(x.kind) && /^\d{4}-\d\d-\d\d$/.test(x.onDate || ""), normSched),
    pcards: readLS(LS.patients, x => typeof x.person === "string" && x.person.trim(), normCard),
    pclients: readLS(LS.clients, x => typeof x.name === "string", normClient),
  };
}
export function saveAll({ shifts, sched, pcards, pclients }) {
  try {
    localStorage.setItem(LS.shifts, JSON.stringify(shifts)); localStorage.setItem(LS.sched, JSON.stringify(sched));
    localStorage.setItem(LS.patients, JSON.stringify(pcards)); localStorage.setItem(LS.clients, JSON.stringify(pclients));
  } catch (e) {}
}

// ---------- patient colors ----------
// Each patient keeps the same color on this device. Newcomers get the first unused color.
const PALETTE = 8;
let colorMap = null;
const loadColors = () => { if (!colorMap) { try { colorMap = JSON.parse(getLS(LS.colors) || "{}") || {}; } catch (e) { colorMap = {}; } } };
export function colorIndex(key) {
  if (!key) return -1;
  loadColors();
  if (!(key in colorMap)) {
    const used = new Set(Object.values(colorMap));
    let i = 0;
    while (used.has(i) && i < PALETTE) i++;
    colorMap[key] = i < PALETTE ? i : Object.keys(colorMap).length % PALETTE;
    setLS(LS.colors, JSON.stringify(colorMap));
  }
  return colorMap[key];
}
// A renamed patient keeps their color.
export function renameColor(from, to) {
  loadColors();
  if (!from || !to || from === to || !(from in colorMap) || to in colorMap) return;
  colorMap[to] = colorMap[from]; delete colorMap[from];
  setLS(LS.colors, JSON.stringify(colorMap));
}
