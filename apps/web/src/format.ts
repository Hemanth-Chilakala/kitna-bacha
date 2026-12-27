import type { Rupees } from "./types.ts";

const IN = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** "₹2,50,000" */
export function rs(n: Rupees): string {
  return `₹${IN.format(n)}`;
}

/** Digits with Indian grouping, no symbol: "2,50,000" */
export function grouped(n: Rupees): string {
  return IN.format(n);
}

function trim(x: number): string {
  return (Math.round(x * 100) / 100).toString();
}

/** "2.5 lakh", "1.25 crore", "50,000" */
export function words(n: Rupees): string {
  if (n >= 10_000_000) return `${trim(n / 10_000_000)} crore`;
  if (n >= 100_000) return `${trim(n / 100_000)} lakh`;
  return IN.format(n);
}

/** "₹2.5 lakh", "₹50,000" */
export function rsWords(n: Rupees): string {
  return `₹${words(n)}`;
}

/** For screen readers: "2.5 lakh rupees" */
export function say(n: Rupees): string {
  return n === 0 ? "0 rupees" : `${words(n)} rupees`;
}

/** Parse a typed amount: digits only, commas and spaces ignored. */
export function parseAmount(s: string): Rupees | null {
  const t = s.replace(/[,\s₹]/g, "");
  if (!/^\d{1,9}$/.test(t)) return null;
  return Number(t);
}
