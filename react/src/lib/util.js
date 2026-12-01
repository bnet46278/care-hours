// Small helpers used everywhere: ids, dates and times, formatting. Same rules as js/util.js in the classic app.

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export const HOUR = 3600000;
export const DAY = 24 * HOUR;

export function weekStart(d) {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday
  return x;
}
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function dur(ms) {
  const mins = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}
export function clockText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
export const tFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
export const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" });
export const shortFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
export const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
export const wdFmt = new Intl.DateTimeFormat(undefined, { weekday: "short" });
export const longDateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const pad = n => String(n).padStart(2, "0");
export const dateVal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeVal = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const endOf = s => s.end ?? Date.now();

// Same rule as the database: "Mom", "mom" and " Mom " are one patient.
export const samePerson = p => String(p || "").replace(/\s+/g, " ").trim().toLowerCase();
export const tidyName = p => String(p || "").replace(/\s+/g, " ").trim();

export const parseDate = d => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd); };
export const atTime = (d, hm) => { const x = new Date(d); const [h, mi] = hm.split(":").map(Number); x.setHours(h, mi, 0, 0); return x.getTime(); };
export const timeLabel = hm => tFmt.format(new Date(atTime(new Date(2000, 0, 1), hm)));
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];   // Monday first, like the week view
export const dayShort = n => wdFmt.format(new Date(2026, 1, 1 + n));   // Feb 1 2026 was a Sunday
export const daysLabel = days => { const d = WEEK_ORDER.filter(x => days.includes(x)); return d.length === 7 ? "Every day" : d.map(dayShort).join(", "); };
export const hrs = ms => `${dur(ms)} [${(ms / HOUR).toFixed(2)}]`;

export function ageOf(dob, now = new Date()) {
  if (!dob) return null;
  const d = parseDate(dob);
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
  return a >= 0 ? a : null;
}

export const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
// Phone numbers are kept as +1XXXXXXXXXX (or + and the international digits). null = not a phone number.
export function normPhone(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? "+" + digits : null;
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits[0] === "1") return "+" + digits;
  return null;
}
export function showPhone(p) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(p || "");
  return m ? `${m[1]}-${m[2]}-${m[3]}` : p || "";
}
