// The period on screen: one week, two weeks (this one and the next), or a calendar month.
// offset counts steps from the current period: weeks (also for 2 weeks, which slides a week at a time) or months.
import { addDays, monthFmt, shortFmt, weekStart, DAY } from "./util.js";

export function viewRange(mode, offset) {
  const now = new Date();
  let start, end;
  if (mode === "month") {
    start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  } else {
    start = addDays(weekStart(now), offset * 7);
    end = addDays(start, mode === "2weeks" ? 14 : 7);
  }
  const days = [];
  for (let d = new Date(start); d < end; d = addDays(d, 1)) days.push(new Date(d));
  return { start, end, days, s: start.getTime(), e: end.getTime() };
}

// Words for the period: "this week", "these 2 weeks", "this month" (or "that ...").
export function periodWords(mode, offset) {
  const now = offset === 0;
  return mode === "month" ? (now ? "this month" : "that month")
    : mode === "2weeks" ? (now ? "these 2 weeks" : "those 2 weeks")
    : now ? "this week" : offset === 1 ? "next week" : offset === -1 ? "last week" : "that week";
}

export function periodTitle(mode, offset, r) {
  if (mode === "month") return monthFmt.format(r.start);
  if (mode === "2weeks") return offset === 0 ? "This week and next" : offset === -1 ? "Last week and this week"
    : `${shortFmt.format(r.start)} – ${shortFmt.format(addDays(r.end, -1))}`;
  return offset === 0 ? "This week" : offset === -1 ? "Last week" : offset === 1 ? "Next week" : `Week of ${shortFmt.format(r.start)}`;
}

// Which period a date falls in, counted from the current one.
export function offsetFor(mode, date) {
  const now = new Date();
  if (mode === "month") return (date.getFullYear() - now.getFullYear()) * 12 + date.getMonth() - now.getMonth();
  return Math.round((weekStart(date) - weekStart(now)) / (7 * DAY));
}

// The log stops at this week; with the schedule showing, you can look ahead.
export const maxAhead = (mode, showSched) => !showSched ? 0 : mode === "month" ? 3 : 12;
