import type { Rupees } from "./types.ts";

/** Indian digit grouping: 500000 -> "5,00,000". */
export function groupIndian(value: Rupees): string {
  const digits = String(value);
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");
  return `${rest},${lastThree}`;
}

export function formatRupees(value: Rupees): string {
  return `₹${groupIndian(value)}`;
}
