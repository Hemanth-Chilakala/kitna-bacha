/**
 * Reader input files and quote checks.
 *
 * An input file holds the text of one or more source documents. Each page
 * starts with a marker line `=== <sourceId> page <n> ===`, where n is the
 * 1-based page of the PDF file. Anything before the first marker is a header.
 */
import { createHash } from "node:crypto";

/** sourceId -> page -> text */
export type Pages = Map<string, Map<number, string>>;

export const PAGE_MARK = /^=== (\S+) page (\d+) ===$/;

export function pageMarker(sourceId: string, page: number): string {
  return `=== ${sourceId} page ${page} ===`;
}

export function parseInput(text: string): Pages {
  const pages: Pages = new Map();
  let lines: string[] | null = null;
  const flush = (sid: string, page: number, body: string[]) => {
    if (!pages.has(sid)) pages.set(sid, new Map());
    pages.get(sid)!.set(page, body.join("\n"));
  };
  let key: [string, number] | null = null;
  for (const line of text.split("\n")) {
    const m = PAGE_MARK.exec(line);
    if (m) {
      if (key && lines) flush(key[0], key[1], lines);
      key = [m[1]!, Number(m[2])];
      if (pages.get(key[0])?.has(key[1])) throw new Error(`Page ${key[1]} of ${key[0]} appears twice in the input.`);
      lines = [];
    } else if (lines) {
      lines.push(line);
    }
  }
  if (key && lines) flush(key[0], key[1], lines);
  return pages;
}

/** The text of one source as it appears in the input, with its page markers. */
export function sourceText(pages: Pages, sourceId: string): string {
  const byPage = pages.get(sourceId);
  if (!byPage) return "";
  return [...byPage.entries()].map(([n, t]) => `${pageMarker(sourceId, n)}\n${t}`).join("\n");
}

export function sha256(text: string | Buffer): string {
  return createHash("sha256").update(text).digest("hex");
}

const PUNCT: [string, string][] = [
  ["\u2018", "'"], ["\u2019", "'"], ["\u201b", "'"], ["\u2032", "'"], ["\u201c", '"'], ["\u201d", '"'],
  ["\u2013", "-"], ["\u2014", "-"], ["\u2010", "-"], ["\u2011", "-"], ["\u2212", "-"], ["\u00a0", " "],
];

/**
 * Same matching rules as data/check.py: ignore case, whitespace, typographic
 * quotes and dashes, and treat the ligatures fi, fl, ff, ffi, ffl and an
 * unmapped glyph (U+FFFD) as the same character.
 */
export function norm(s: string): string {
  let t = s.normalize("NFKC").replaceAll("\u00ad", "");
  for (const [a, b] of PUNCT) t = t.replaceAll(a, b);
  t = t.toLowerCase();
  t = t.replace(/ff[il]|f[fil]|\ufffd/g, "\x01");
  return t.replace(/\s+/g, " ").trim();
}

export const QUOTE_WORDS = { min: 5, max: 39 };

export interface QuoteCheck {
  ok: boolean;
  reason: string | null;
}

/** Is this quote, word for word, on the stated page of the text the reader was given? */
export function checkQuote(pages: Pages, sourceId: string, page: number, quote: string): QuoteCheck {
  const words = quote.trim().split(/\s+/).filter(Boolean).length;
  if (words < QUOTE_WORDS.min) return { ok: false, reason: `quote has ${words} words; at least ${QUOTE_WORDS.min} are needed` };
  if (words > QUOTE_WORDS.max) return { ok: false, reason: `quote has ${words} words; at most ${QUOTE_WORDS.max} are allowed` };
  const byPage = pages.get(sourceId);
  if (!byPage) return { ok: false, reason: `source "${sourceId}" is not in the input` };
  const text = byPage.get(page);
  if (text === undefined) return { ok: false, reason: `${sourceId} has no page ${page} in the input` };
  const q = norm(quote);
  const n = norm(text);
  if (n.includes(q) || n.replaceAll(" ", "").includes(q.replaceAll(" ", ""))) return { ok: true, reason: null };
  return { ok: false, reason: `not found on ${sourceId} page ${page}` };
}
