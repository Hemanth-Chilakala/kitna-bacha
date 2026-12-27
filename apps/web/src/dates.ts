// Calendar arithmetic on YYYY-MM-DD strings. No time zones: everything is UTC days.
import type { IsoDate } from "./types.ts";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY = 86_400_000;

export function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
}

/** Strict: a real calendar date between 1990 and 2100. */
export function isIsoDate(s: unknown): s is IsoDate {
  if (typeof s !== "string") return false;
  const m = ISO.exec(s);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  return y >= 1990 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function toDay(s: IsoDate): number {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

export function fromDay(n: number): IsoDate {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

export function addDays(s: IsoDate, n: number): IsoDate {
  return fromDay(toDay(s) + n);
}

/** The k-th anniversary of start. A 29 February start uses 28 February in common years. */
export function anniversary(start: IsoDate, k: number): IsoDate {
  const [y, m, d] = start.split("-").map(Number) as [number, number, number];
  const yy = y + k;
  const dd = m === 2 && d === 29 && !isLeap(yy) ? 28 : d;
  return `${String(yy).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

/** 0-based policy year containing date, or -1 before the start. */
export function policyYearOf(start: IsoDate, date: IsoDate): number {
  if (date < start) return -1;
  let n = Number(date.slice(0, 4)) - Number(start.slice(0, 4));
  while (n > 0 && anniversary(start, n) > date) n--;
  while (anniversary(start, n + 1) <= date) n++;
  return n;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "14 Aug 2026" */
export function showDate(s: IsoDate): string {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "14 August 2026", for screen readers. */
export function sayDate(s: IsoDate): string {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS_LONG[m - 1]} ${y}`;
}

export function monthName(m: number): string {
  return MONTHS_LONG[m - 1] ?? "";
}
