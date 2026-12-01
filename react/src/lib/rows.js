// Turning records into rows of the online database and back. Same columns as js/storage.js in the classic app.

const iso = ms => new Date(ms).toISOString();
const hhmm = t => t ? String(t).slice(0, 5) : null;

export const shiftToRow = (s, owner) => ({
  owner, id: s.id, start_at: iso(s.start), end_at: s.end ? iso(s.end) : null,
  person: s.person, note: s.note, deleted: s.deleted, updated_at: iso(s.updatedAt),
});
export const shiftFromRow = r => ({
  id: r.id, start: Date.parse(r.start_at), end: r.end_at ? Date.parse(r.end_at) : null,
  person: r.person || "", note: r.note || "", updatedAt: Date.parse(r.updated_at), deleted: !!r.deleted, dirty: false, failed: false,
});

export const schedToRow = (e, owner) => ({
  owner, id: e.id, kind: e.kind, person: e.kind === "off" ? "" : e.person, days: e.kind === "weekly" ? e.days : [],
  on_date: e.onDate, until_date: e.untilDate, start_time: e.startTime, end_time: e.endTime,
  note: e.kind === "off" ? "" : e.note, deleted: e.deleted, updated_at: iso(e.updatedAt),
});
export const schedFromRow = r => ({
  id: r.id, kind: r.kind, person: r.person || "", days: (r.days || []).map(Number), onDate: r.on_date, untilDate: r.until_date || null,
  startTime: hhmm(r.start_time), endTime: hhmm(r.end_time), note: r.note || "",
  updatedAt: Date.parse(r.updated_at), deleted: !!r.deleted, dirty: false, failed: false,
});

// "cl" is the card's client. Its details are also copied onto the card, so older copies of the app still show who pays.
// "withClient" is false for a database before version 8, which has no clients.
export const cardToRow = (c, owner, cl, withClient = true) => {
  const row = {
    owner, id: c.id, person: c.person, birth_date: c.birthDate, address: c.address, email: c.email, phone: c.phone, notes: c.notes,
    payer_same: c.payerSame, payer_name: cl ? cl.name : c.payerName, payer_address: cl ? cl.address : c.payerAddress,
    payer_email: cl ? cl.email : c.payerEmail, payer_phone: cl ? cl.phone : c.payerPhone,
    payer_relationship: c.payerRel, deleted: c.deleted, updated_at: iso(c.updatedAt),
  };
  if (withClient) row.client_id = c.clientId || null;
  return row;
};
export const cardFromRow = r => ({
  id: r.id, person: r.person || "", birthDate: r.birth_date || null, address: r.address || "", email: r.email || "", phone: r.phone || "",
  notes: r.notes || "", payerSame: !!r.payer_same, payerName: r.payer_name || "", payerAddress: r.payer_address || "",
  payerEmail: r.payer_email || "", payerPhone: r.payer_phone || "", payerRel: r.payer_relationship || "",
  clientId: r.client_id || null, updatedAt: Date.parse(r.updated_at), deleted: !!r.deleted, dirty: false, failed: false,
});

export const clientToRow = (c, owner) => ({ owner, id: c.id, name: c.name, address: c.address, email: c.email, phone: c.phone,
  deleted: c.deleted, updated_at: iso(c.updatedAt) });
export const clientFromRow = r => ({ id: r.id, name: r.name || "", address: r.address || "", email: r.email || "", phone: r.phone || "",
  updatedAt: Date.parse(r.updated_at), deleted: !!r.deleted, dirty: false, failed: false });

// A database set up with an older setup.sql has no table for this yet.
export const missingTable = e => !!e && (e.code === "PGRST205" || e.code === "42P01" || /schema cache|does not exist/i.test(e.message || ""));
export const isNetworkError = e => !e || !e.code || /fetch|network|load failed/i.test(e.message || "");

// Every row, 1,000 at a time.
export async function fetchAll(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data: rows, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
