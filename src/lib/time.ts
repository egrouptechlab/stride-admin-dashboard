/**
 * Time on screen is East Africa Time; time on the wire is UTC (spec rule 8). Kenya keeps UTC+3
 * all year, so the conversion is a fixed offset and the output is the same on every runtime.
 */
import type { StatusTone } from "@/components/ui/status-badge";
import { MONTHS_SHORT } from "./format";

const EAT_OFFSET_MS = 3 * 3600_000;
const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, "0");

/** The wall-clock parts of an instant in EAT. */
function eatParts(time: number) {
  const eat = new Date(time + EAT_OFFSET_MS);
  return {
    year: eat.getUTCFullYear(),
    month: eat.getUTCMonth(),
    day: eat.getUTCDate(),
    hours: eat.getUTCHours(),
    minutes: eat.getUTCMinutes(),
  };
}

/** e.g. "11 Nov 2026, 14:05 EAT" for `2026-11-11T11:05:00Z`; "—" for a value it can't read. */
export function formatDateTime(value: string): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return "—";
  const { year, month, day, hours, minutes } = eatParts(time);
  return `${pad(day)} ${MONTHS_SHORT[month]} ${year}, ${pad(hours)}:${pad(minutes)} EAT`;
}

/** e.g. "01 Jan 2027" for `2026-12-31T21:00:00Z`: the EAT day, the same on server and browser. */
export function formatEatDate(value: string): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return "—";
  const { year, month, day } = eatParts(time);
  return `${pad(day)} ${MONTHS_SHORT[month]} ${year}`;
}

/** The EAT calendar day (`YYYY-MM-DD`) at `now`. */
export function eatToday(now: Date = new Date()): string {
  const { year, month, day } = eatParts(now.getTime());
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

/** UTC midnight of a valid `YYYY-MM-DD`, or a thrown error for anything else (e.g. 30 Feb). */
function utcMidnight(day: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error(`Not a date: ${day}`);
  const [year, month, date] = match.slice(1).map(Number);
  const time = Date.UTC(year, month - 1, date);
  const check = new Date(time);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date)
    throw new Error(`Not a date: ${day}`);
  return time;
}

/**
 * The UTC instants a list filter sends for EAT days `first`…`last` (inclusive): `from` is the
 * start of `first` in EAT, `to` the start of the day after `last` (exclusive), as the contract's
 * `from`/`to` expect.
 */
export function eatDayToUtcRange(
  first: string,
  last: string = first
): { from: string; to: string } {
  const start = utcMidnight(first);
  const end = utcMidnight(last);
  if (end < start) throw new Error("The range ends before it starts");
  return {
    from: new Date(start - EAT_OFFSET_MS).toISOString(),
    to: new Date(end + DAY_MS - EAT_OFFSET_MS).toISOString(),
  };
}

/** A span as the largest whole unit: "45 min", "3 h", "2 d". */
function span(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

export interface SlaState {
  overdue: boolean;
  tone: StatusTone;
  label: string;
}

/**
 * Where a case stands against its SLA (`createdAt` + `slaSeconds`): neutral while there is time,
 * a warning in the last quarter, danger once the deadline has passed.
 */
export function slaState(createdAt: string, slaSeconds: number, now: Date = new Date()): SlaState {
  const total = slaSeconds * 1000;
  const left = Date.parse(createdAt) + total - now.getTime();
  if (left <= 0) return { overdue: true, tone: "danger", label: `Overdue ${span(-left)}` };
  return {
    overdue: false,
    tone: left <= total / 4 ? "warning" : "neutral",
    label: `${span(left)} left`,
  };
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** "Good morning" before noon, "Good afternoon" before 5 pm, else "Good evening", in EAT. */
export function eatGreeting(now: Date = new Date()): string {
  const { hours } = eatParts(now.getTime());
  return hours < 12 ? "Good morning" : hours < 17 ? "Good afternoon" : "Good evening";
}

/** Today in EAT, written out: "Thursday, 12 Nov 2026". */
export function formatEatLongDate(now: Date = new Date()): string {
  const { year, month, day } = eatParts(now.getTime());
  const weekday = new Date(Date.UTC(year, month, day)).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${pad(day)} ${MONTHS_SHORT[month]} ${year}`;
}

/** `2026-12-01T09:30` in East Africa Time (UTC+3, no daylight saving) as the service's UTC time. */
export function eatToServiceTime(local: string): string {
  const instant = new Date(Date.parse(`${local}:00+03:00`));
  return instant.toISOString().slice(0, 19);
}

/** The service's UTC time (`2026-12-08T22:30:00`) as a datetime-local value in EAT (`2026-12-09T01:30`). */
export function serviceTimeToEat(utc: string): string {
  const time = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(utc) ? utc : `${utc}Z`);
  if (Number.isNaN(time)) return "";
  const { year, month, day, hours, minutes } = eatParts(time);
  return `${year}-${pad(month + 1)}-${pad(day)}T${pad(hours)}:${pad(minutes)}`;
}
