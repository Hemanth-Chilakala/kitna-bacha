// Share card, drawn in the browser. Shows the plan and the two balances only: no names, no dates.
import type { PolicyConfig, StayResult } from "./types.ts";
import type { AppState } from "./scenario.ts";
import { rs, words } from "./format.ts";
import { dedShare, split } from "./ui/Bar.tsx";
import { policyName } from "./ui/Proof.tsx";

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

export function drawCard(state: AppState, policy: PolicyConfig, next: StayResult, url: string, alt?: StayResult): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  const sc = state.scenario;
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  // ledger rules
  g.strokeStyle = C.rule; g.lineWidth = 1;
  for (let y = 560; y < H; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.fillStyle = C.over; g.fillRect(0, 0, 14, H);

  g.fillStyle = C.ink; g.font = `600 64px ${SERIF}`; g.fillText("Kitna Bacha?", 72, 118);
  g.fillStyle = C.ink2; g.font = `28px ${SANS}`; g.fillText("What will my next hospital bill cost me?", 72, 162);
  g.font = `24px ${SANS}`;
  g.fillText(`${policyName(policy)} · cover ₹${words(sc.sumInsured)} · deductible ₹${words(sc.deductible)}`, 72, 214, W - 144);

  const known = next.payout !== null && next.deductibleBefore !== null && next.coverBefore !== null;
  const x = 72, y = 300, w = W - 144, h = 64;
  const share = dedShare(sc.deductible, sc.sumInsured);
  const dw = Math.round(w * share) - 6, cx = x + dw + 12, cw = w - dw - 12;
  // tracks
  g.fillStyle = C.dedT; rounded(g, x, y, dw, h, 12); g.fill();
  g.fillStyle = C.covT; rounded(g, cx, y, cw, h, 12); g.fill();
  if (known) {
    const s = split({ deductible: sc.deductible, cover: sc.sumInsured, dedLeft: next.deductibleBefore, coverLeft: next.coverBefore, bill: state.next.eligible });
    const f = (part: number, whole: number, len: number) => (whole > 0 ? (Math.min(part, whole) / whole) * len : 0);
    g.save(); rounded(g, x, y, dw, h, 12); g.clip();
    g.fillStyle = hatch(g, C.ded); g.fillRect(x, y, f(s.dedUsed, sc.deductible, dw), h);
    g.fillStyle = C.ded; g.fillRect(x + f(s.dedUsed, sc.deductible, dw), y, f(s.toDed, sc.deductible, dw), h);
    g.restore();
    g.save(); rounded(g, cx, y, cw, h, 12); g.clip();
    g.fillStyle = hatch(g, C.cov); g.fillRect(cx, y, f(s.coverUsed, sc.sumInsured, cw), h);
    g.fillStyle = C.cov; g.fillRect(cx + f(s.coverUsed, sc.sumInsured, cw), y, f(s.toCover, sc.sumInsured, cw), h);
    g.restore();
  }
  // gate
  g.fillStyle = C.ink; g.fillRect(x + dw + 3, y - 18, 6, h + 36);

  g.textBaseline = "alphabetic";
  g.fillStyle = C.ink2; g.font = `22px ${SANS}`;
  g.fillText("Left before it starts paying", x, y - 34);
  g.textAlign = "right"; g.fillText("Cover left this year", x + w, y - 34); g.textAlign = "left";
  g.fillStyle = "#7a4d00"; g.font = `600 44px ${SERIF}`;
  g.fillText(known ? rs(next.deductibleBefore!) : "?", x, y + h + 62);
  g.fillStyle = C.cov; g.textAlign = "right";
  g.fillText(known ? rs(next.coverBefore!) : "?", x + w, y + h + 62); g.textAlign = "left";

  g.fillStyle = C.ink; g.font = `600 34px ${SANS}`;
  const pay = (r: StayResult) => `${r.mayAdd.length ? "at least " : ""}${rs(r.payout!)}`;
  const other = alt && alt.payout !== null && alt.payout !== next.payout ? ` or ${pay(alt)}` : "";
  const line = known ? `On a ₹${words(state.next.eligible)} bill now, the policy would pay ${pay(next)}${other}` : "Next bill: cannot say from the documents";
  g.fillText(line, x, 500, w);
  g.fillStyle = C.ink2; g.font = `20px ${SANS}`;
  g.fillText("Eligible amounts. Not advice. Not affiliated with any insurer.", x, 540);
  g.textAlign = "right"; g.fillText(url, x + w, 540); g.textAlign = "left";
  return cv;
}
