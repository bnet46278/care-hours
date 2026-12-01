// An in-memory stand-in for the Care Hours database, used only by the tests.
// It follows the same access rules as setup.sql, so the app behaves as it would against Supabase:
//   * people read and change only their own shifts, schedule and shares
//   * a payer reads a caregiver's shifts and schedule only for patients shared with them
//   * a payer sees a caregiver's time off (never a note), and the caregiver's display name
//   * people message each other only when one shares a patient with the other; only the two of them
//     can read a message, and only the recipient can mark it read (nothing else can change)
//   * a caregiver who holds weeks shows payers only the shifts that start before their shared_through,
//     and shared_through can never move back (version 5)
//   * patient cards: the caregiver owns them; payers who can see that patient can read and edit them,
//     but can't add, rename or remove one (version 6)
//   * caregivers added to a patient card read and edit it too, and payers see it when any of its
//     caregivers shares that patient with them; the caregiver who set it up, a caregiver on it, or its payer
//     adds caregivers; the one who set it up or the payer removes them; an added caregiver can leave (version 7)
//   * clients are their own records, unique by email + phone, seen and edited by the people on a linked
//     patient card and the client themselves; adding a patient who's already in Care Hours makes a request
//     that only the patient's client can approve (version 8)
//   * profiles have an address and a role ('', 'caregiver' or 'client') (version 9)
//   * rename_patient renames a patient for everyone on the card: the card, and the shifts, schedule and shares
//     of its caregivers; allowed for those caregivers and the patient's client or payer (version 10)
//   * holding weeks goes patient by patient: shared_weeks says how far each patient is shared; payers see a
//     shift once it starts before the later of that and the profile's shared_through (version 11)
//   * signed-out visitors get nothing
import { randomUUID } from "crypto";

/** A database row. Columns are as in setup.sql; rows are plain records, as Supabase sends them. */
export type Row = Record<string, any>;
export interface Tables {
  shifts: Row[]; schedule: Row[]; shares: Row[]; profiles: Row[]; messages: Row[]; patients: Row[];
  patient_members: Row[]; clients: Row[]; patient_requests: Row[]; shared_weeks: Row[];
}
export type TableName = keyof Tables;
/** The signed-in person a request comes from (id is null when signed out). */
export interface Me { id: string | null; email: string }
export interface DbError { code?: string; message: string }
export interface DbResult { data: any; error: DbError | null }
export type FilterOp = "eq" | "neq" | "in" | "is";
/** One request from the fake Supabase client in the browser (see supabase-fake-client.js). */
export interface DbQuery {
  op: "login" | "function" | "rpc" | "select" | "insert" | "upsert" | "update" | "delete";
  uid?: string | null; email?: string;
  table?: TableName; rows?: Row[]; vals?: Row; filters?: [string, FilterOp, any][];
  order?: string; range?: [number, number]; single?: boolean;
  /** rpc: the function's name and arguments; function: the Edge Function's name and body */
  name?: string; args?: Record<string, any>; body?: Record<string, any>;
}
/** An email the "notify" Edge Function sent. */
export interface SentEmail { to: string; kind: "invite" | "notice" | "request"; person: string }
type Contact = { id: string | null; email: string; display_name: string; phone: string; role: "payer" | "caregiver" };

// "Mom", "mom" and " Mom " are the same patient, as in setup.sql.
const samePerson = (p: unknown): string => String(p || "").replace(/\s+/g, " ").trim().toLowerCase();
const KEYS: Record<TableName, string[]> = { shifts: ["owner", "id"], schedule: ["owner", "id"], shares: ["owner", "viewer_email", "person"], profiles: ["id"], messages: ["id"], patients: ["owner", "id"], patient_members: ["owner", "id", "member_email"],
  clients: ["id"], patient_requests: ["owner", "id", "requester"], shared_weeks: ["owner", "person"] };
const OWNER: Record<TableName, string> = { shifts: "owner", schedule: "owner", shares: "owner", profiles: "id", messages: "sender", patients: "owner", patient_members: "owner", clients: "owner", patient_requests: "requester", shared_weeks: "owner" };
// Columns people may set themselves, as granted in setup.sql (everything else is filled in by the database).
const INSERT_COLS: Partial<Record<TableName, string[]>> = { messages: ["recipient", "body"] };
const UPDATE_COLS: Partial<Record<TableName, string[]>> = { messages: ["read_at"] };

class FakeDb {
  version: number;
  /** email -> user id */
  users: Map<string, string>;
  tables: Tables;
  clock: number;
  /** Called with the table name after a write, like Supabase's live updates. */
  onChange: ((table: TableName) => void) | null;
  /** Emails the "notify" Edge Function sent. */
  emails: SentEmail[];
  /** false: the Edge Function isn't deployed */
  functions: boolean;
  /** false: the Edge Function has no email service of its own (only Supabase's invites go out) */
  smtp: boolean;

  // now: the time the database clock starts at (each new row is a second later than the last).
  // version: acts like a database set up with that version of setup.sql (10: no shared_weeks; 9: no rename_patient; 8: no address or role on profiles; 7: no client records; 6: no shared patient cards; 5: no patient cards; 4: also no week holding; 3: also no messages or phone numbers).
  constructor({ now = Date.now() as number | Date, version = 11 }: { now?: number | Date; version?: number } = {}) {
    this.version = version;
    this.users = new Map();   // email -> id
    this.tables = { shifts: [], schedule: [], shares: [], profiles: [], messages: [], patients: [], patient_members: [], clients: [], patient_requests: [], shared_weeks: [] };
    this.clock = +now;
    this.onChange = null;     // called with the table name after a write, like Supabase's live updates
    this.emails = [];         // emails the "notify" Edge Function sent: {to, kind: "invite" | "notice" | "request", person}
    this.functions = true;    // false: the Edge Function isn't deployed
    this.smtp = true;         // false: the Edge Function has no email service of its own (only Supabase's invites go out)
  }
  stamp(): string { this.clock += 1000; return new Date(this.clock).toISOString(); }

  // ---------- helpers for tests ----------
  rows(table: TableName): Row[] { return this.tables[table].map(r => ({ ...r })); }
  userId(email: string): string | undefined { return this.users.get(email.toLowerCase()); }
  emailOf(id: string | null): string | null { for (const [e, i] of this.users) if (i === id) return e; return null; }

  // ---------- my_contacts() and can_message() from setup.sql ----------
  contacts(me: Me): Contact[] {
    const out = new Map<string, Contact>();
    const add = (id: string | null, email: string, role: Contact["role"]) => {
      if (out.has(email)) return;
      const p = this.tables.profiles.find(r => r.id === id) || {};
      out.set(email, { id: id || null, email, display_name: p.display_name || "", phone: p.phone || "", role });
    };
    const rows: [string | null, string, Contact["role"]][] = [];
    for (const s of this.tables.shares) if (s.owner === me.id) rows.push([this.users.get(s.viewer_email) || null, s.viewer_email, "payer"]);
    for (const s of this.tables.shares) if (me.email && s.viewer_email === me.email && s.owner !== me.id) rows.push([s.owner, this.emailOf(s.owner) ?? "", "caregiver"]);
    rows.sort((a, b) => a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]));
    for (const r of rows) add(...r);
    return [...out.values()];
  }
  // is_patient_member(), can_view_patient() and patient_card_owners() from setup.sql
  isMember(owner: string, id: string, me: Me): boolean {
    return !!me.email && this.tables.patient_members.some(m => m.owner === owner && m.id === id && m.member_email === me.email);
  }
  canViewCard(owner: string, id: string, person: string, me: Me): boolean {
    if (this.canViewPatient(owner, person, me)) return true;
    return this.tables.patient_members.some(m => m.owner === owner && m.id === id && this.users.has(m.member_email) &&
      this.canViewPatient(this.users.get(m.member_email) ?? "", person, me));
  }
  isCardPayer(owner: string, id: string, me: Me): boolean {
    return this.tables.patients.some(p => p.owner === owner && p.id === id && !p.deleted && this.canViewCard(p.owner, p.id, p.person, me));
  }
  canAddCaregiver(owner: string, id: string, me: Me): boolean {
    return !!me.id && (owner === me.id || this.isMember(owner, id, me) || this.isCardPayer(owner, id, me) || this.isCardClient(owner, id, me));
  }
  // is_card_client() and can_see_client() from setup.sql (version 8)
  isCardClient(owner: string, id: string, me: Me): boolean {
    if (!me.email) return false;
    const p = this.tables.patients.find(x => x.owner === owner && x.id === id && !x.deleted);
    const c = p && p.client_id && this.tables.clients.find(x => x.id === p.client_id && !x.deleted);
    return !!c && c.email === me.email;
  }
  canSeeClient(cid: string, me: Me): boolean {
    if (!me.id) return false;
    const c = this.tables.clients.find(x => x.id === cid);
    if (c && (c.owner === me.id || (me.email && c.email === me.email))) return true;
    return this.tables.patients.some(p => p.client_id === cid && !p.deleted &&
      (p.owner === me.id || this.isMember(p.owner, p.id, me) || this.canViewCard(p.owner, p.id, p.person, me)));
  }
  cardOwners(me: Me): { owner: string; name: string | null }[] {
    const out = new Map<string, { owner: string; name: string | null }>();
    for (const p of this.tables.patients)
      if (p.owner !== me.id && !p.deleted && (this.isMember(p.owner, p.id, me) || this.canViewCard(p.owner, p.id, p.person, me))) {
        const pr = this.tables.profiles.find(r => r.id === p.owner) || {};
        out.set(p.owner, { owner: p.owner, name: pr.display_name || this.emailOf(p.owner) });
      }
    return [...out.values()];
  }
  // rename_patient() from setup.sql (version 10)
  renamePatient({ the_owner, the_id, the_old, the_new }: Record<string, any>, me: Me): DbResult {
    const no = { data: null, error: { code: "42501", message: "Not allowed" } };
    const nm = String(the_new || "").replace(/\s+/g, " ").trim(), was = samePerson(the_old);
    if (!was) return no;
    if (nm.length < 1 || nm.length > 100) return { data: null, error: { code: "23514", message: "Enter a name up to 100 characters" } };
    if (the_owner !== me.id && !this.tables.patients.some(p => p.owner === the_owner && p.id === the_id && !p.deleted && samePerson(p.person) === was)) return no;
    if (!this.canAddCaregiver(the_owner, the_id, me)) return no;
    const cgs = new Set([the_owner, ...this.tables.patient_members.filter(m => m.owner === the_owner && m.id === the_id && this.users.has(m.member_email))
      .map(m => this.users.get(m.member_email))]);
    if (samePerson(nm) !== was && this.tables.patients.some(p => cgs.has(p.owner) && !p.deleted && samePerson(p.person) === samePerson(nm)))
      return { data: null, error: { code: "23505", message: "Another patient already has that name" } };
    const at = this.stamp();
    for (const p of this.tables.patients) if (cgs.has(p.owner) && !p.deleted && samePerson(p.person) === was) Object.assign(p, { person: nm, updated_at: at });
    for (const r of this.tables.shifts) if (cgs.has(r.owner) && samePerson(r.person) === was) Object.assign(r, { person: nm, updated_at: at });
    for (const r of this.tables.schedule) if (cgs.has(r.owner) && r.kind !== "off" && samePerson(r.person) === was) Object.assign(r, { person: nm, updated_at: at });
    if (samePerson(nm) !== was) this.tables.shares = this.tables.shares.filter(n => !(cgs.has(n.owner) && samePerson(n.person) === samePerson(nm) &&
      this.tables.shares.some(o => o.owner === n.owner && o.viewer_email === n.viewer_email && samePerson(o.person) === was)));
    for (const r of this.tables.shares) if (cgs.has(r.owner) && samePerson(r.person) === was) r.person = nm;
    for (const r of this.tables.patient_requests) if (r.owner === the_owner && r.id === the_id) r.person = nm;
    if (samePerson(nm) !== was) {
      this.tables.shared_weeks = this.tables.shared_weeks.filter(r => !(cgs.has(r.owner) && r.person === samePerson(nm)));
      for (const r of this.tables.shared_weeks) if (cgs.has(r.owner) && r.person === was) r.person = samePerson(nm);
    }
    for (const t of ["patients", "shifts", "schedule", "shares", "patient_requests"] as const) this.changed(t);
    return { data: nm, error: null };
  }
  // shift_released() from setup.sql
  released(owner: string, startAt: string, person: string): boolean {
    const p = this.tables.profiles.find(r => r.id === owner);
    if (!p || !p.hold_weeks) return true;
    const w = this.version >= 11 && this.tables.shared_weeks.find(r => r.owner === owner && r.person === samePerson(person));
    const thru = Math.max(p.shared_through ? Date.parse(p.shared_through) : -Infinity, w ? Date.parse(w.shared_through) : -Infinity);
    return Date.parse(startAt) < thru;
  }
  canMessage(other: string | null, me: Me): boolean { return !!other && other !== me.id && this.contacts(me).some(c => c.id === other); }

  // ---------- access rules ----------
  sharedWithMe(owner: string, me: Me): boolean {
    return !!me.email && this.tables.shares.some(s => s.owner === owner && s.viewer_email === me.email);
  }
  canViewPatient(owner: string, person: string, me: Me): boolean {
    return !!me.email && samePerson(person) !== "" &&
      this.tables.shares.some(s => s.owner === owner && s.viewer_email === me.email && samePerson(s.person) === samePerson(person));
  }
  canRead(table: TableName, r: Row, me: Me): boolean {
    if (!me.id) return false;
    if (table === "shifts") return r.owner === me.id || (this.canViewPatient(r.owner, r.person, me) && this.released(r.owner, r.start_at, r.person));
    if (table === "schedule") return r.owner === me.id ||
      (r.kind === "off" ? this.sharedWithMe(r.owner, me) : this.canViewPatient(r.owner, r.person, me));
    if (table === "shares") return r.owner === me.id || r.viewer_email === me.email;
    if (table === "profiles") return r.id === me.id || this.sharedWithMe(r.id, me);
    if (table === "messages") return r.sender === me.id || r.recipient === me.id;
    if (table === "patients") return r.owner === me.id || this.isMember(r.owner, r.id, me) || this.canViewCard(r.owner, r.id, r.person, me) || this.isCardClient(r.owner, r.id, me);
    if (table === "clients") return this.canSeeClient(r.id, me);
    if (table === "patient_requests") return r.requester === me.id || this.isCardClient(r.owner, r.id, me);
    if (table === "patient_members") return this.canAddCaregiver(r.owner, r.id, me);
    if (table === "shared_weeks") return r.owner === me.id || this.canViewPatient(r.owner, r.person, me);
    return false;
  }
  canWrite(table: TableName, r: Row, me: Me): boolean {
    if (table === "messages") return !!me.id && r.sender === me.id && this.canMessage(r.recipient, me);
    if (table === "clients") {
      const old = this.tables.clients.find(x => x.id === r.id);
      return !!me.id && (old ? old.owner === me.id : r.owner === me.id);
    }
    if (table === "patient_requests") return false;   // only through request_patient()
    if (table === "patient_members") return this.canAddCaregiver(r.owner, r.id, me) && r.member_email !== me.email &&
      this.tables.patients.some(p => p.owner === r.owner && p.id === r.id);
    return !!me.id && r[OWNER[table]] === me.id;
  }
  check(table: TableName, r: Row): string | DbError | null {
    if (table === "shares") {
      if (r.viewer_email !== String(r.viewer_email || "").toLowerCase()) return "viewer_email must be lowercase";
      if (!String(r.person || "").trim()) return "a share needs a patient";
    }
    if (table === "messages" && !(String(r.body || "").trim().length >= 1 && String(r.body).trim().length <= 2000)) return "a message needs 1 to 2000 characters";
    if (table === "profiles" && String(r.phone || "").length > 30) return "phone is too long";
    if (table === "profiles" && String(r.address || "").length > 500) return "address is too long";
    if (table === "profiles" && !["", "caregiver", "client"].includes(r.role || "")) return "role must be caregiver or client";
    if (table === "clients") {
      if (r.email !== String(r.email || "").trim().toLowerCase()) return "client email must be lowercase";
      if (r.email && r.phone && !r.deleted && this.tables.clients.some(x => x.id !== r.id && !x.deleted && x.email === r.email && x.phone === r.phone))
        return { code: "23505", message: 'duplicate key value violates unique constraint "clients_email_phone_key"' };
    }
    if (table === "patient_members" && !(r.member_email === String(r.member_email || "").trim().toLowerCase() && r.member_email.indexOf("@") > 0))
      return "member_email must be a lowercase email";
    if (table === "patients") {
      const t = String(r.person || "").trim();
      if (!t || t.length > 100) return "a patient needs a name of 1 to 100 characters";
      const limits: [string, number][] = [["address", 500], ["email", 200], ["phone", 30], ["notes", 5000], ["payer_name", 100], ["payer_address", 500], ["payer_email", 200], ["payer_phone", 30], ["payer_relationship", 100]];
      for (const [k, n] of limits) if (String(r[k] || "").length > n) return `${k} is too long`;
    }
    if (table === "shifts" && r.end_at && Date.parse(r.end_at) < Date.parse(r.start_at)) return "shift ends before it starts";
    if (table === "schedule" && !r.deleted) {
      if (r.kind === "off" && (r.person || r.note)) return "time off can't have a patient or a note";
      if (r.kind !== "off" && (!String(r.person || "").trim() || !r.start_time || !r.end_time)) return "a scheduled shift needs a patient and times";
      if (r.kind === "weekly" && !(r.days || []).length) return "a repeating shift needs at least one day";
    }
    return null;
  }

  // ---------- the request handler the fake client talks to ----------
  handle(q: DbQuery): DbResult {
    if (q.op === "login") {
      const email = (q.email ?? "").toLowerCase();
      if (!this.users.has(email)) this.users.set(email, randomUUID());
      return { data: { id: this.users.get(email), email }, error: null };
    }
    const me: Me = { id: q.uid || null, email: (q.email || "").toLowerCase() };
    if (q.op === "function") return this.notify(q, me);
    if (q.op === "rpc") {
      if (!me.id) return { data: null, error: { code: "42501", message: "permission denied" } };
      if (q.name === "patient_card_owners" && this.version >= 7) return { data: this.cardOwners(me), error: null };
      if (q.name === "find_client" && this.version >= 8) {
        const args = q.args ?? {};
        const em = String(args.the_email || "").trim().toLowerCase(), ph = String(args.the_phone || "").trim();
        const c = em && ph && this.tables.clients.find(x => !x.deleted && x.email === em && x.phone === ph);
        return { data: c ? [{ id: c.id, name: c.name, address: c.address, email: c.email, phone: c.phone }] : [], error: null };
      }
      if (q.name === "request_patient" && this.version >= 8) {
        const { the_person, the_birth, the_phone } = q.args || {};
        if (!me.email || !the_birth || !String(the_phone || "").trim() || !samePerson(the_person)) return { data: "none", error: null };
        const hit = this.tables.patients.filter(p => !p.deleted && p.owner !== me.id && samePerson(p.person) === samePerson(the_person) &&
            p.birth_date === the_birth && p.phone === String(the_phone).trim())
          .sort((x, y) => String(x.updated_at).localeCompare(String(y.updated_at)))[0];
        if (!hit) return { data: "none", error: null };
        if (this.isMember(hit.owner, hit.id, me) || this.tables.patient_requests.some(r => r.owner === hit.owner && r.id === hit.id && r.requester === me.id))
          return { data: "already", error: null };
        const pr: Row = this.tables.profiles.find(x => x.id === me.id) || {};
        this.tables.patient_requests.push({ owner: hit.owner, id: hit.id, requester: me.id, requester_email: me.email,
          requester_name: pr.display_name || "", person: String(the_person).trim(), created_at: this.stamp() });
        return { data: "requested", error: null };
      }
      if (q.name === "approve_patient_request" && this.version >= 8) {
        const { the_owner, the_id, the_requester } = q.args || {};
        if (!this.isCardClient(the_owner, the_id, me)) return { data: null, error: { code: "42501", message: "Only the patient's client can approve this" } };
        const i = this.tables.patient_requests.findIndex(r => r.owner === the_owner && r.id === the_id && r.requester === the_requester);
        if (i < 0) return { data: false, error: null };
        const r = this.tables.patient_requests.splice(i, 1)[0];
        if (!this.tables.patient_members.some(m => m.owner === the_owner && m.id === the_id && m.member_email === r.requester_email))
          this.tables.patient_members.push({ owner: the_owner, id: the_id, member_email: r.requester_email, created_at: this.stamp() });
        return { data: true, error: null };
      }
      if (q.name === "patient_exists" && this.version >= 7) {
        const { the_person, the_birth, the_phone } = q.args || {};
        const ok = !!the_birth && !!String(the_phone || "").trim() && !!samePerson(the_person) &&
          this.tables.patients.some(p => !p.deleted && p.owner !== me.id && samePerson(p.person) === samePerson(the_person) &&
            p.birth_date === the_birth && p.phone === String(the_phone).trim());
        return { data: ok, error: null };
      }
      if (q.name === "rename_patient" && this.version >= 10) return this.renamePatient(q.args || {}, me);
      if (q.name === "my_contacts" && this.version >= 4) return { data: this.contacts(me), error: null };
      return { data: null, error: { code: "PGRST202", message: `Could not find the function public.${q.name}` } };
    }
    const table = (this.version < 4 && q.table === "messages") || (this.version < 6 && q.table === "patients")
      || (this.version < 7 && q.table === "patient_members")
      || (this.version < 8 && (q.table === "clients" || q.table === "patient_requests"))
      || (this.version < 11 && q.table === "shared_weeks") || !q.table ? null : this.tables[q.table];
    if (this.version < 4 && q.table === "profiles" && (q.rows || []).some(r => "phone" in r))
      return { data: null, error: { code: "PGRST204", message: "Could not find the 'phone' column of 'profiles' in the schema cache" } };
    for (const col of ["address", "role"])
      if (this.version < 9 && q.table === "profiles" && (q.rows || []).some(r => col in r))
        return { data: null, error: { code: "PGRST204", message: `Could not find the '${col}' column of 'profiles' in the schema cache` } };
    if (!table || !q.table) return { data: null, error: { code: "PGRST205", message: `Could not find the table 'public.${q.table}'` } };
    const tn: TableName = q.table;
    if (!me.id) return { data: null, error: { code: "42501", message: `permission denied for table ${q.table}` } };
    const matches = (r: Row) => (q.filters || []).every(([c, op, v]) =>
      op === "eq" ? r[c] === v : op === "neq" ? r[c] !== v : op === "in" ? v.includes(r[c]) : op === "is" ? (r[c] ?? null) === v : true);
    const denied = { data: null, error: { code: "42501", message: `permission denied for table ${q.table}` } };
    const key = (r: Row) => KEYS[tn].map(k => r[k]).join("|");

    if (q.op === "select") {
      let out = table.filter(r => this.canRead(tn, r, me) && matches(r));
      const order = q.order, range = q.range;
      if (order) out = [...out].sort((a, b) => String(a[order]).localeCompare(String(b[order])));
      if (range) out = out.slice(range[0], range[1] + 1);
      out = out.map(r => ({ ...r }));
      return { data: q.single ? (out[0] || null) : out, error: null };
    }
    if (q.op === "insert" || q.op === "upsert") {
      const allowed = INSERT_COLS[tn];
      for (const raw of q.rows ?? []) {
        if (allowed && Object.keys(raw).some(k => !allowed.includes(k))) return denied;
        const row: Row = { ...raw };
        if (q.table === "shared_weeks") row.person = samePerson(row.person);   // the keep_week_shared trigger
        if (q.table === "messages") Object.assign(row, { id: randomUUID(), read_at: null, created_at: this.stamp() });
        if (!(OWNER[tn] in row)) row[OWNER[tn]] = me.id;
        if (!this.canWrite(tn, row, me)) return { data: null, error: { code: "42501", message: `new row violates row-level security policy for table "${q.table}"` } };
        const bad = this.check(tn, row);
        if (bad) return { data: null, error: typeof bad === "object" ? bad : { code: "23514", message: bad } };
        const i = table.findIndex(r => key(r) === key(row));
        // The keep_shared_through trigger: a shared week can't be unshared.
        if (q.table === "profiles" && i >= 0 && "shared_through" in row && table[i].shared_through &&
            (!row.shared_through || Date.parse(row.shared_through) < Date.parse(table[i].shared_through)))
          return { data: null, error: { code: "23514", message: "A shared week can't be unshared" } };
        if (q.table === "shared_weeks" && i >= 0 && Date.parse(row.shared_through) < Date.parse(table[i].shared_through))
          return { data: null, error: { code: "23514", message: "A shared week can't be unshared" } };
        if (this.version < 5 && q.table === "profiles" && ("hold_weeks" in row || "shared_through" in row))
          return { data: null, error: { code: "PGRST204", message: "Could not find the 'hold_weeks' column of 'profiles' in the schema cache" } };
        if (i >= 0 && q.op === "insert") return { data: null, error: { code: "23505", message: "duplicate key" } };
        if (i >= 0) table[i] = { ...table[i], ...row }; else table.push({ created_at: this.stamp(), ...row });
      }
      this.changed(tn);
      return { data: null, error: null };
    }
    if (q.op === "update") {
      const vals: Row = q.vals ?? {}, allowed = UPDATE_COLS[tn];
      if (allowed && Object.keys(vals).some(k => !allowed.includes(k))) return denied;
      const mayUpdate = (r: Row) => q.table === "messages" ? r.recipient === me.id
        : q.table === "patients" ? r.owner === me.id || this.isMember(r.owner, r.id, me) || this.canViewCard(r.owner, r.id, r.person, me) || this.isCardClient(r.owner, r.id, me)
        : q.table === "clients" ? this.canSeeClient(r.id, me)
        : r[OWNER[tn]] === me.id;
      // The guard_client_edit trigger: only the caregiver who added a client removes it.
      if (q.table === "clients") for (const r of table) if (matches(r) && r.owner !== me.id && mayUpdate(r) &&
          (("owner" in vals && vals.owner !== r.owner) || ("id" in vals && vals.id !== r.id) || ("deleted" in vals && !!vals.deleted !== !!r.deleted)))
        return { data: null, error: { code: "42501", message: "Only the caregiver who added a client can remove it" } };
      // The guard_patient_edit trigger: only the owner renames or removes a patient card.
      if (q.table === "patients") for (const r of table) if (matches(r) && r.owner !== me.id && mayUpdate(r) &&
          (("owner" in vals && vals.owner !== r.owner) || ("id" in vals && vals.id !== r.id) ||
           ("deleted" in vals && !!vals.deleted !== !!r.deleted) || ("person" in vals && samePerson(vals.person) !== samePerson(r.person))))
        return { data: null, error: { code: "42501", message: "Only the caregiver can rename or remove a patient" } };
      for (const r of table) if (matches(r) && mayUpdate(r)) {
        const bad = this.check(tn, { ...r, ...vals });
        if (bad) return { data: null, error: typeof bad === "object" ? bad : { code: "23514", message: bad } };
      }
      for (const r of table) if (matches(r) && this.canRead(tn, r, me) && mayUpdate(r)) Object.assign(r, vals);
      this.changed(tn);
      return { data: null, error: null };
    }
    if (q.op === "delete") {
      if (q.table === "messages") return denied;   // nobody deletes messages
      if (q.table === "clients") return denied;   // never deleted outright
      const mayDelete = (r: Row) => q.table === "patient_requests" ? r.requester === me.id || this.isCardClient(r.owner, r.id, me)
        : q.table === "patient_members"
        ? r.owner === me.id || this.isCardPayer(r.owner, r.id, me) || (!!me.email && r.member_email === me.email)
        : this.canWrite(tn, r, me);
      const keep = table.filter(r => !(matches(r) && mayDelete(r)));
      this.tables[tn] = keep;
      return { data: null, error: null };
    }
    return { data: null, error: { code: "400", message: "unsupported" } };
  }
  // The "notify" Edge Function (supabase/functions/notify/index.ts), with the same checks.
  notify(q: DbQuery, me: Me): DbResult {
    if (!this.functions || q.name !== "notify") return { data: null, error: { message: "Function not found" } };
    if (!me.id) return { data: null, error: { message: "Sign in first" } };
    const b = q.body || {};
    if (b.action === "invite") {
      const email = String(b.email || "").trim().toLowerCase();
      if (!this.tables.shares.some(s => s.owner === me.id && s.viewer_email === email && samePerson(s.person) === samePerson(b.person)))
        return { data: null, error: { message: "Not your client" } };
      if (!this.users.has(email)) { this.emails.push({ to: email, kind: "invite", person: b.person }); return { data: { sent: "invite" }, error: null }; }
      if (this.smtp) this.emails.push({ to: email, kind: "notice", person: b.person });
      return { data: { sent: this.smtp ? "notice" : "none", registered: true }, error: null };
    }
    if (b.action === "request") {
      const r = this.tables.patient_requests.filter(x => x.requester === me.id && samePerson(x.person) === samePerson(b.person)).pop();
      if (!r) return { data: null, error: { message: "No request" } };
      const p = this.tables.patients.find(x => x.owner === r.owner && x.id === r.id);
      const c = p && p.client_id && this.tables.clients.find(x => x.id === p.client_id);
      if (!c || !c.email || !this.smtp) return { data: { sent: "none" }, error: null };
      this.emails.push({ to: c.email, kind: "request", person: p.person });
      return { data: { sent: "notice" }, error: null };
    }
    return { data: null, error: { message: "Unknown action" } };
  }
  changed(table: TableName) { if (this.onChange) this.onChange(table); }
}

export { FakeDb, samePerson };
