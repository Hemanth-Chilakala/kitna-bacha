// Share card, drawn in the browser. Shows the plan and the two balances only: no names, no dates.
import type { IsoDate, PolicyConfig, Rupees, StayResult } from "./types.ts";
import { showDate } from "./dates.ts";
import { rs, words } from "./format.ts";
import { dedShare, split } from "./ui/Bar.tsx";
import { planLabel } from "./ui/Proof.tsx";

const W = 1200, H = 630;
export const SITE = "https://hemanth-chilakala.github.io/kitna-bacha/";
export const SITE_HOST = "hemanth-chilakala.github.io/kitna-bacha";
const SERIF = '"KB Serif", "Noto Serif", Georgia, serif';
const SANS = '"KB Sans", system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

/** Canvas text does not wait for web fonts, so load the ones the card uses first. */
export async function cardFontsReady(): Promise<void> {
  try {
    await Promise.all(['600 64px "KB Serif"', '600 44px "KB Serif"', '400 28px "KB Sans"', '600 34px "KB Sans"'].map((f) => document.fonts.load(f, "₹0")));
  } catch { /* fall back to system fonts */ }
}
const C = { paper: "#f6f1e7", ink: "#1d2133", ink2: "#4b4f60", rule: "#d8cdb8", ded: "#d9971a", dedT: "#f2dcae", cov: "#2a3a8f", covT: "#d9ddef", over: "#b2392a" };

function rounded(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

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
  g.strokeStyle = C.rule; g.lineWidth = 1;
  for (let y = 580; y < H; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.fillStyle = C.over; g.fillRect(0, 0, 14, H);

  g.fillStyle = C.ink; g.font = `600 60px ${SERIF}`; g.fillText("Kitna Bacha?", 72, 108);
  g.fillStyle = C.ink2; g.font = `26px ${SANS}`; g.fillText("How much could my super top-up pay on the next bill?", 72, 150, W - 144);
  g.font = `22px ${SANS}`;
  g.fillText(`${planLabel(c.policy)} · base cover ₹${words(c.cover)} · deductible ₹${words(c.deductible)}`, 72, 198, W - 144);

  const pay = (r: StayResult) => (r.payout === null ? "cannot say" : `${r.mayAdd.length ? "base calculation " : ""}${rs(r.payout)}`);
  const x = 72, w = W - 144;
  const foot = (y: number) => {
    g.fillStyle = C.ink2; g.font = `19px ${SANS}`;
    g.fillText("Eligible amounts, base cover only. Not advice. Not affiliated with any insurer.", x, y, w * 0.62);
    g.textAlign = "right"; g.fillText(c.url, x + w, y); g.textAlign = "left";
  };
  g.textBaseline = "alphabetic";

  // Two readings, or not sure about earlier stays: no single balance picture, only labelled lines.
  if (alt || c.ifUsed) {
    g.fillStyle = C.ink; g.font = `600 30px ${SANS}`;
    g.fillText(`On a ₹${words(c.eligible)} bill on ${showDate(c.date)}:`, x, 262, w);
    const rows: { label: string | null; r: StayResult; used?: StayResult | undefined }[] = alt
      ? [{ label: c.label ?? null, r: next, used: c.ifUsed }, { label: alt.label, r: alt.result, used: alt.ifUsed }]
      : [{ label: null, r: next, used: c.ifUsed }];
    let y = 316;
    for (const row of rows) {
      if (row.label) { g.fillStyle = C.cov; g.font = `700 22px ${SANS}`; g.fillText(row.label, x, y, w); y += 34; }
      g.fillStyle = C.ink; g.font = `26px ${SANS}`;
      if (row.used) {
        g.fillText(`With no earlier stays: ${pay(row.r)}.`, x, y, w); y += 34;
        if (row.used.payout !== null && row.r.payout !== null && row.used.payout > row.r.payout) { g.fillText(`If the deductible is already met and cover remains: up to ${rs(row.used.payout)}.`, x, y, w); y += 34; }
      } else {
        const bal = row.r.deductibleBefore !== null && row.r.coverBefore !== null ? ` Deductible left ${rs(row.r.deductibleBefore)}, base cover left ${rs(row.r.coverBefore)}.` : "";
        g.fillText(`The super top-up would pay ${pay(row.r)}.${bal}`, x, y, w); y += 34;
      }
      y += 10;
    }
    if (c.ifUsed) { g.fillStyle = C.ink; g.font = `26px ${SANS}`; g.fillText("Earlier payouts could also leave less cover, even none.", x, y, w); }
    foot(574);
    return cv;
  }

  const known = next.payout !== null && next.deductibleBefore !== null && next.coverBefore !== null;
  const y = 278, h = 60;
  const share = dedShare(c.deductible, c.cover);
  const dw = Math.round(w * share) - 6, cx = x + dw + 12, cw = w - dw - 12;
  g.fillStyle = C.dedT; rounded(g, x, y, dw, h, 12); g.fill();
  g.fillStyle = C.covT; rounded(g, cx, y, cw, h, 12); g.fill();
  if (known) {
    const s = split({ deductible: c.deductible, cover: c.cover, dedLeft: next.deductibleBefore, coverLeft: next.coverBefore, bill: c.eligible });
    const f = (part: number, whole: number, len: number) => (whole > 0 ? (Math.min(part, whole) / whole) * len : 0);
    g.save(); rounded(g, x, y, dw, h, 12); g.clip();
    g.fillStyle = hatch(g, C.ded); g.fillRect(x, y, f(s.dedUsed, c.deductible, dw), h);
    g.fillStyle = C.ded; g.fillRect(x + f(s.dedUsed, c.deductible, dw), y, f(s.toDed, c.deductible, dw), h);
    g.restore();
    g.save(); rounded(g, cx, y, cw, h, 12); g.clip();
    g.fillStyle = hatch(g, C.cov); g.fillRect(cx, y, f(s.coverUsed, c.cover, cw), h);
    g.fillStyle = C.cov; g.fillRect(cx + f(s.coverUsed, c.cover, cw), y, f(s.toCover, c.cover, cw), h);
    g.restore();
  }
  g.fillStyle = C.ink; g.fillRect(x + dw + 3, y - 18, 6, h + 36);
  g.fillStyle = C.ink2; g.font = `21px ${SANS}`;
  g.fillText("Deductible left: paid by you or other cover", x, y - 32, w / 2);
  g.textAlign = "right"; g.fillText("Base cover left this year", x + w, y - 32); g.textAlign = "left";
  g.fillStyle = "#7a4d00"; g.font = `600 42px ${SERIF}`;
  g.fillText(known ? rs(next.deductibleBefore!) : "?", x, y + h + 56);
  g.fillStyle = C.cov; g.textAlign = "right";
  g.fillText(known ? rs(next.coverBefore!) : "?", x + w, y + h + 56); g.textAlign = "left";
  g.fillStyle = C.ink; g.font = `600 30px ${SANS}`;
  g.fillText(`On a ₹${words(c.eligible)} bill on ${showDate(c.date)}, the super top-up would pay ${pay(next)}`, x, 468, w);
  foot(530);
  return cv;
}
