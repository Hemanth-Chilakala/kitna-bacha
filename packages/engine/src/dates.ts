import type { IsoDate } from "./types.ts";

/** A calendar date with no time of day and no time zone. */
export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Parses YYYY-MM-DD. Returns null for anything that is not a real calendar date. */
export function parseIsoDate(value: unknown): CalendarDate | null {
  if (typeof value !== "string") return null;
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isValidIsoDate(value: unknown): value is IsoDate {
  return parseIsoDate(value) !== null;
}

export function formatIsoDate({ year, month, day }: CalendarDate): IsoDate {
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function requireDate(value: IsoDate): CalendarDate {
  const parsed = parseIsoDate(value);
  if (!parsed) throw new Error(`Not a valid calendar date: ${String(value)}`);
  return parsed;
}

/**
 * The n-th anniversary of start. A 29 February start falls on 28 February
 * in common years (contract rule 1).
 */
export function anniversary(start: IsoDate, n: number): IsoDate {
  const s = requireDate(start);
  const year = s.year + n;
  const day = s.month === 2 && s.day === 29 && !isLeapYear(year) ? 28 : s.day;
  return formatIsoDate({ year, month: s.month, day });
}

/**
 * 0-based policy year that contains date: the number of anniversaries of start
 * on or before date. Negative when date is before start.
 * YYYY-MM-DD strings with four-digit years sort in calendar order, so plain
 * string comparison is exact.
 */
export function policyYearOf(start: IsoDate, date: IsoDate): number {
  const s = requireDate(start);
  const d = requireDate(date);
  let n = d.year - s.year;
  if (date < anniversary(start, n)) n -= 1;
  return n;
}
