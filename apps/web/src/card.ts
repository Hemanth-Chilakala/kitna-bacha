// Share card, drawn in the browser. Shows the plan and the two balances only: no names, no dates.
import type { IsoDate, PolicyConfig, Rupees, StayResult } from "./types.ts";
import { showDate } from "./dates.ts";
import { rs, words } from "./format.ts";
import { dedShare, split } from "./ui/Bar.tsx";
import { planLabel } from "./ui/Proof.tsx";

const W = 1200, H = 630;
export const SITE = "https://hemanth-chilakala.github.io/kitna-bacha/";
export const SITE_HOST = "hemanth-chilakala.github.io/kitna-bacha";
const SANS = '"KB Sans", system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

/** Canvas text does not wait for web fonts, so load the ones the card uses first. */
export async function cardFontsReady(): Promise<void> {
  try {
    await Promise.all(['400 28px "KB Sans"', '600 34px "KB Sans"', '800 64px "KB Sans"'].map((f) => document.fonts.load(f, "₹0")));
  } catch { /* fall back to system fonts */ }
}
const C = { paper: "#ffffff", ink: "#121212", ink2: "#54524e", ded: "#ff5a1f", dedT: "#ffe4d8", dedInk: "#b03000", cov: "#1f3dff", covT: "#dde2ff" };

function hatch(g: CanvasRenderingContext2D, color: string): CanvasPattern | string {
  const c = document.createElement("canvas");
  c.width = c.height = 14;
  const h = c.getContext("2d");
  if (!h) return color;
  h.fillStyle = color; h.globalAlpha = 0.55; h.fillRect(0, 0, 14, 14);
  h.globalAlpha = 1; h.strokeStyle = color; h.lineWidth = 3;
  h.beginPath(); h.moveTo(-2, 16); h.lineTo(16, -2); h.stroke();
  return g.createPattern(c, "repeat") ?? color;
}

export interface CardInput {
  policy: PolicyConfig; next: StayResult; date: IsoDate; eligible: Rupees; cover: Rupees; deductible: Rupees; url: string;
  label?: string; alt?: { label: string; result: StayResult; ifUsed?: StayResult | undefined }; ifUsed?: StayResult;
}

export function drawCard(c: CardInput): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  const { next, alt } = c;
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  const x = 60, w = W - 2 * x;
  g.fillStyle = C.ink; g.font = `800 52px ${SANS}`; g.fillText("Kitna Bacha?", x, 88);
  g.fillStyle = C.ink2; g.font = `24px ${SANS}`;
  g.fillText(`${planLabel(c.policy)} · base cover ₹${words(c.cover)} · deductible ₹${words(c.deductible)}`, x, 128, w);

  const pay = (r: StayResult) => (r.payout === null ? "cannot say" : `${r.mayAdd.length ? "base calculation " : ""}${rs(r.payout)}`);
  const foot = (y: number) => {
    g.fillStyle = C.ink2; g.font = `20px ${SANS}`;
    g.fillText("Eligible amounts, base cover only. Not advice. Not affiliated with any insurer.", x, y, w * 0.61);
    g.textAlign = "right"; g.fillText(c.url, x + w, y); g.textAlign = "left";
  };
  g.textBaseline = "alphabetic";

  // Two readings, or not sure about earlier stays: no single balance picture, only labelled lines.
  if (alt || c.ifUsed) {
    g.fillStyle = C.ink; g.font = `800 48px ${SANS}`;
    g.fillText(`On a ₹${words(c.eligible)} bill on ${showDate(c.date)}:`, x, 232, w);
    const rows: { label: string | null; r: StayResult; used?: StayResult | undefined }[] = alt
      ? [{ label: c.label ?? null, r: next, used: c.ifUsed }, { label: alt.label, r: alt.result, used: alt.ifUsed }]
      : [{ label: null, r: next, used: c.ifUsed }];
    let y = 292;
    for (const row of rows) {
      if (row.label) { g.fillStyle = C.cov; g.font = `700 26px ${SANS}`; g.fillText(row.label, x, y, w); y += 38; }
      g.fillStyle = C.ink; g.font = `28px ${SANS}`;
      if (row.used) {
        g.fillText(`With no earlier stays: ${pay(row.r)}.`, x, y, w); y += 38;
        if (row.used.payout !== null && row.r.payout !== null && row.used.payout > row.r.payout) { g.fillText(`If the deductible is already met and cover remains: up to ${rs(row.used.payout)}.`, x, y, w); y += 38; }
      } else {
        const bal = row.r.deductibleBefore !== null && row.r.coverBefore !== null ? ` Deductible left ${rs(row.r.deductibleBefore)}, base cover left ${rs(row.r.coverBefore)}.` : "";
        g.fillText(`The super top-up would pay ${pay(row.r)}.${bal}`, x, y, w); y += 38;
      }
      y += 10;
    }
    if (c.ifUsed) { g.fillStyle = C.ink; g.font = `28px ${SANS}`; g.fillText("Earlier payouts could also leave less cover, even none.", x, y, w); }
    g.fillStyle = C.ded; g.fillRect(0, 556, W * 0.26, 20); g.fillStyle = C.cov; g.fillRect(W * 0.26 + 6, 556, W, 20); g.fillStyle = C.ink; g.fillRect(W * 0.26, 550, 6, 32);
    foot(610);
    return cv;
  }

  const known = next.payout !== null && next.deductibleBefore !== null && next.coverBefore !== null;
  g.fillStyle = C.ink; g.font = `600 30px ${SANS}`;
  g.fillText(`On a ₹${words(c.eligible)} bill on ${showDate(c.date)}, the super top-up would pay${known && next.mayAdd.length ? " (base calculation)" : ""}`, x, 200, w);
  g.fillStyle = C.cov; g.font = `800 132px ${SANS}`;
  g.fillText(known ? rs(next.payout!) : "Cannot say", x - 4, 322, w);

  // The bar runs edge to edge, like the picture on the site.
  const y = 366, h = 96, gate = 8;
  const dw = Math.round(W * dedShare(c.deductible, c.cover)), cx = dw + gate, cw = W - cx;
  g.fillStyle = C.dedT; g.fillRect(0, y, dw, h);
  g.fillStyle = C.covT; g.fillRect(cx, y, cw, h);
  if (known) {
    const s = split({ deductible: c.deductible, cover: c.cover, dedLeft: next.deductibleBefore, coverLeft: next.coverBefore, bill: c.eligible });
    const f = (part: number, whole: number, len: number) => (whole > 0 ? (Math.min(part, whole) / whole) * len : 0);
    const part = (from: number, used: number, fresh: number, whole: number, len: number, color: string) => {
      g.fillStyle = hatch(g, color); g.fillRect(from, y, f(used, whole, len), h);
      g.fillStyle = color; g.fillRect(from + f(used, whole, len), y, f(fresh, whole, len), h);
    };
    part(0, s.dedUsed, s.toDed, c.deductible, dw, C.ded);
    part(cx, s.coverUsed, s.toCover, c.cover, cw, C.cov);
  }
  g.fillStyle = C.ink; g.fillRect(dw, y - 14, gate, h + 28);
  const bal = (label: string, value: number | null, color: string, at: number, align: CanvasTextAlign) => {
    g.textAlign = align;
    g.fillStyle = C.ink2; g.font = `22px ${SANS}`; g.fillText(label, at, y + h + 40, w / 2);
    g.fillStyle = color; g.font = `800 44px ${SANS}`; g.fillText(known ? rs(value!) : "?", at, y + h + 84);
    g.textAlign = "left";
  };
  bal("Deductible left: you or other cover", next.deductibleBefore, C.dedInk, x, "left");
  bal("Base cover left this year", next.coverBefore, C.cov, x + w, "right");
  foot(606);
  return cv;
}
