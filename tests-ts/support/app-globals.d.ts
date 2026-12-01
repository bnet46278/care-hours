// What the tests use from inside a Care Hours page (in page.evaluate). The app is plain browser scripts that
// share one set of global names (see ../../js/state.js and the files after it); these are the ones the tests
// touch, with the shapes the app keeps them in. They exist only in the page, never in the test process.

/** A shift: start and end are times in ms; end is null while clocked in. */
interface AppShift {
  id: string; start: number; end: number | null; person: string; note: string;
  updatedAt: number; deleted: boolean; dirty: boolean; failed: boolean;
}
/** A schedule entry: a repeating shift, a one-time shift, or time off. Dates "YYYY-MM-DD", times "HH:MM". */
interface AppSchedEntry {
  id: string; kind: "weekly" | "once" | "off"; person: string; days: number[];
  onDate: string; untilDate: string | null; startTime: string | null; endTime: string | null; note: string;
  updatedAt: number; deleted: boolean; dirty: boolean; failed: boolean;
}
/** A patient card. */
interface AppCard {
  id: string; person: string; birthDate: string | null; address: string; email: string; phone: string; notes: string;
  payerSame: boolean; payerName: string; payerAddress: string; payerEmail: string; payerPhone: string; payerRel: string;
  clientId: string | null; updatedAt: number; deleted: boolean; dirty: boolean; failed: boolean;
  /** Only on other people's cards: whose card it is. */
  owner?: string;
}
/** A client: the person who pays for a patient's care. */
interface AppClient {
  id: string; name: string; address: string; email: string; phone: string;
  updatedAt: number; deleted: boolean; dirty: boolean; failed: boolean;
}

/** The fake Supabase client (support/supabase-fake-client.js), as the app and the tests call it. */
interface FakeResult { data: any; error: { code?: string; message: string } | null }
interface FakeQuery extends PromiseLike<FakeResult> {
  select(columns?: string): FakeQuery;
  insert(rows: Record<string, any> | Record<string, any>[]): FakeQuery;
  upsert(rows: Record<string, any> | Record<string, any>[], options?: Record<string, any>): FakeQuery;
  update(values: Record<string, any>): FakeQuery;
  delete(): FakeQuery;
  eq(column: string, value: any): FakeQuery;
  neq(column: string, value: any): FakeQuery;
  in(column: string, values: any[]): FakeQuery;
  order(column: string, options?: Record<string, any>): FakeQuery;
  range(from: number, to: number): FakeQuery;
  maybeSingle(): FakeQuery;
  single(): FakeQuery;
}
interface FakeSupabaseClient {
  from(table: string): FakeQuery;
  rpc(name: string, args?: Record<string, any>): Promise<FakeResult>;
}

interface Window {
  supabase: { createClient(url: string, key: string, options?: Record<string, any>): FakeSupabaseClient };
  /** Set by the fake client: tells the page a message changed, like Supabase Realtime. */
  __fakeRealtime?: () => void;
  CARE_HOURS_CONFIG: { supabaseUrl: string; supabaseAnonKey: string };
}

// The app's own data on this device.
declare let shifts: AppShift[];
declare let sched: AppSchedEntry[];
declare let pcards: AppCard[];
declare let pclients: AppClient[];

// The app's own functions.
/** "Mom", "mom" and " Mom " are the same patient. */
declare function samePerson(name: string): string;
/** The patients on the pickers, as each is spelled. */
declare function patientList(): string[];
/** A patient's color number on this device (-1 for none). */
declare function patientColor(name: string): number;
declare function renderAll(): void;
declare function renderSync(): void;
/** Deletes a shift (keeps a marker so other devices learn about it). */
declare function remove(id: string): void;
declare function putCard(card: Partial<AppCard> & { id: string; person: string }): void;
/** The id for a new card, from its name unless a renamed card already uses that id. */
declare function freshCardId(name: string): string;
/** A phone number in +1 form, "" for none, or null when it isn't a phone number. */
declare function normPhone(phone: string): string | null;
/** Makes the signed-in client's client record match their Account Card. */
declare function ensureMyClient(): Promise<{ id: string; error?: undefined } | { id?: undefined; error: string }>;
