/*
 * Plain pages for people who search for the question instead of the app.
 * Built from the same policy data and engine as the calculator, so the two cannot disagree.
 * Every amount below comes from simulate(); every quote from data/policies.
 */
import { HDFC_ID, lengthsOffered, POLICIES, policyFor, simulate } from "./engine-adapter.ts";
import { rs } from "./format.ts";
import type { PolicyConfig } from "@kitna-bacha/engine";

export const SITE = "https://hemanth-chilakala.github.io/kitna-bacha/";
export interface Page { path: string; title: string; html: string }

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Our own amounts: an earlier bill of three quarters of the deductible, then one of one and a half times it. */
export function threeCases(p: PolicyConfig) {
  const sumInsured = p.options.sumInsured[0]!;
  const deductible = p.options.deductible[0]!;
  const first = deductible * 0.75;
  const next = deductible * 1.5;
  const pay = (earlier: string | null, admission: string) => {
    const stays = [...(earlier ? [{ id: "earlier", admission: earlier, eligible: first }] : []), { id: "next", admission, eligible: next }];
    const r = simulate(p, { policyId: p.id, start: "2026-02-01", sumInsured, deductible, stays });
    return r.stays.map((s) => s.payout);
  };
  const [alone] = pay(null, "2026-08-14");
  const [sameFirst, same] = pay("2026-03-10", "2026-08-14");
  const [, after] = pay("2026-03-10", "2027-08-14");
  // A deductible that runs for the whole policy period: the same earlier bill, with the next one after that period ends.
  const [, afterTerm] = p.deductibleReset === "policy_term" ? pay("2026-03-10", `${2026 + p.termYears}-08-14`) : [0, null];
  if (alone == null || same == null || after == null || sameFirst !== 0 || afterTerm === undefined) throw new Error(`${p.id}: the page example has no definite answer`);
  return { sumInsured, deductible, first, next, alone, same, after, afterTerm };
}

function table(p: PolicyConfig): string {
  const c = threeCases(p);
  return `<table><caption>${rs(c.sumInsured)} cover, ${rs(c.deductible)} deductible. Eligible bills. Our own example.</caption>
<thead><tr><th scope="col">Earlier bill</th><th scope="col">Super top-up pays on the next bill, ${rs(c.next)}</th></tr></thead><tbody>
<tr><th scope="row">None</th><td>${rs(c.alone)}</td></tr>
<tr><th scope="row">${rs(c.first)}, same policy year (it paid ₹0)</th><td>${rs(c.same)}</td></tr>
${p.deductibleReset === "policy_term"
    ? `<tr><th scope="row">${rs(c.first)}, an earlier policy year of the same policy period (it paid ₹0)</th><td>${rs(c.after)}</td></tr>
<tr><th scope="row">${rs(c.first)}, in the policy period before (it paid ₹0)</th><td>${rs(c.afterTerm!)}</td></tr>`
    : `<tr><th scope="row">${rs(c.first)}, the policy year before (it paid ₹0)</th><td>${rs(c.after)}</td></tr>`}</tbody></table>
${p.id === HDFC_ID ? `<p class="note">For a patient aged 80 or younger. Above 80, this policy adds a 10% co-payment (wording, page 15).</p>` : ""}`;
}

const LIMITS = `<p class="note">These are calculations on eligible amounts, base cover only. The insurer decides what is eligible, and other terms can change a payout. They assume the policy is renewed without a break on the same terms. We use the admission date to choose the policy year; a wording may not settle that. This is not advice, and we have no link with any insurer.</p>`;

function quotes(p: PolicyConfig, keys: ("deductibleScope" | "deductibleReset")[]): string {
  const seen = new Set<string>();
  return keys.flatMap((k) => p.clauses[k] ?? []).filter((c) => !seen.has(c.quote) && seen.add(c.quote)).map((c) => {
    const s = p.sources.find((x) => x.id === c.sourceId)!;
    return `<blockquote><p>“${esc(c.quote)}”</p><footer><a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>, page ${c.page}, ${esc(c.section)}</footer></blockquote>`;
  }).join("\n");
}

function shell(path: string, title: string, description: string, body: string): Page {
  const up = "../".repeat(path.split("/").filter(Boolean).length);
  const html = `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${path}"><meta property="og:image" content="${SITE}og.png"><meta name="twitter:card" content="summary_large_image">
<title>${esc(title)} | Kitna Bacha?</title>
<style>
@font-face{font-family:"KB Sans";src:url("${up}fonts/AnekLatin.woff2") format("woff2");font-weight:400 800;font-display:swap}
:root{--bg:#fff;--soft:#f3f2f0;--ink:#121212;--ink-2:#54524e;--rule:#dddad5;--cov:#1f3dff;--ded:#ff5a1f}
@media (prefers-color-scheme:dark){:root{--bg:#111112;--soft:#222225;--ink:#f5f4f2;--ink-2:#b9b6b0;--rule:#3a3a3e;--cov:#aeb9ff}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:1.125rem/1.5 "KB Sans",system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}
.in{max-width:52rem;margin:0 auto;padding:0 20px}header{padding:20px 0}header a{color:var(--ink);font-weight:800;font-size:1.5rem;letter-spacing:-.02em;text-decoration:none}
.strip{display:flex;height:18px;background:linear-gradient(90deg,var(--ded) 26%,var(--ink) 26% calc(26% + 6px),#1f3dff calc(26% + 6px))}
h1,h2{font-weight:800;letter-spacing:-.015em;line-height:1.06;text-wrap:balance}h1{font-size:clamp(2rem,6.5vw,3.5rem);margin:1em 0 .5em}h2{font-size:1.75rem;margin:2em 0 .5em}
a{color:var(--cov);text-underline-offset:3px}.lead{font-size:1.3125rem;line-height:1.4}.go{display:inline-block;background:#1f3dff;color:#fff;padding:14px 26px;border-radius:999px;font-weight:700;text-decoration:none;margin:16px 0}
table{width:100%;border-collapse:collapse;margin:16px 0}caption{text-align:left;color:var(--ink-2);font-size:1rem;padding-bottom:8px}th,td{text-align:left;padding:14px 12px 14px 0;border-bottom:1.5px solid var(--rule);font-weight:400;vertical-align:middle}thead th{font-weight:600;border-bottom:2px solid var(--ink);vertical-align:bottom}td{font-weight:800;font-size:1.5rem;letter-spacing:-.01em;color:var(--cov);font-variant-numeric:tabular-nums;white-space:nowrap}
blockquote{margin:14px 0;padding:16px 20px;background:var(--soft);border-radius:14px}blockquote p{margin:0 0 .4em;font-size:1.1875rem}blockquote footer,.note{color:var(--ink-2);font-size:1rem}.end{padding:24px 0 40px;color:var(--ink-2)}
</style>
</head>
<body>
<header><div class="in"><a href="${up}">Kitna Bacha?</a></div></header>
<div class="strip"></div>
<main class="in">
<h1>${esc(title)}</h1>
${body}
<p><a class="go" href="${up}#my-own">Work out my own next bill</a></p>
${LIMITS}
</main>
<footer class="end"><p class="in">Free, no login, no trackers.</p></footer>
</body>
</html>
`;
  return { path, title, html };
}

const plain = (p: PolicyConfig) => `${p.product}${p.plan ? ` ${p.plan}` : ""}`;

function when(p: PolicyConfig): string {
  if (p.deductibleReset === "policy_year") return "It starts again every policy year.";
  const y = lengthsOffered(p.id) ?? [p.termYears];
  return `It starts again when the policy period ends (this plan is sold for ${y.join(" or ")} years), not every year.`;
}

function planPage(p: PolicyConfig): Page {
  const long = p.deductibleReset !== "policy_year";
  const q = policyFor(p.id, long ? 3 : null) ?? p;
  const c = threeCases(q);
  return shell(`answers/${p.id}/`, `When does the deductible start again on ${plain(p)}?`,
    `${plain(p)} (${p.insurer}): when the deductible starts again, with the clause and page, and what a hospital bill that paid ₹0 does to the next payout.`,
    `<p class="lead"><strong>${when(p)}</strong> Eligible bills add up towards it, including a bill the super top-up paid ₹0 on.</p>
<h2>What the document says</h2>
${quotes(q, ["deductibleReset", "deductibleScope"])}
<p class="note">${esc(p.insurer)}, UIN ${esc(p.uin)}. Read on ${esc(p.sources[0]!.retrieved)}. Insurers revise their wording: check the one you were given.</p>
<h2>What that does to the next bill</h2>
${table(q)}
<p>${long ? `On a 3-year policy the earlier bill still counts a year later, because the same deductible is running. On a 2-year policy it does too, until the two years end.` : `In the same policy year the earlier bill adds ${rs(c.same - c.alone)}. After the anniversary it adds nothing, because the deductible has started again.`}</p>
<p><a href="../zero-rupee-claim/">Does a hospital bill that paid ₹0 count at all?</a></p>`);
}

function zeroPage(): Page {
  const list = [...POLICIES].sort((a, b) => a.insurer.localeCompare(b.insurer) || plain(a).localeCompare(plain(b)));
  const p = POLICIES[0]!;
  const c = threeCases(p);
  return shell("answers/zero-rupee-claim/", "Does a hospital bill that paid ₹0 count towards my super top-up deductible?",
    "Yes, if the insurer accepts the bill as eligible and it falls in the same deductible period. What that does to the next payout, with the clauses from three insurers' documents.",
    `<p class="lead"><strong>In the four plans we read, yes:</strong> if the insurer accepts the bill as eligible and it falls in the same deductible period, it uses up part of the deductible even when the super top-up pays ₹0. The next bill can then pay more.</p>
<h2>The same next bill, three histories</h2>
${table(p)}
<p>The next bill is the same each time. The earlier bill, which looked useless, adds ${rs(c.same - c.alone)}. On this plan (${esc(plain(p))}) that ends at the policy anniversary, when the deductible starts again.</p>
<h2>What to find out before the next bill</h2>
<ol><li>Which earlier hospital bills since the deductible last started did the insurer accept as eligible, including those that paid ₹0? Count other family members’ bills only if the policy shares one deductible across them.</li>
<li>When does the deductible start again: every policy year, or when a longer policy period ends?</li>
<li>Is it one deductible for all bills together (aggregate), or one for each bill? If it is one for each bill, earlier small bills do not reduce the next bill’s deductible.</li></ol>
<h2>When it starts again, plan by plan</h2>
<ul>${list.map((x) => `<li><a href="../${x.id}/">${esc(plain(x))}</a> (${esc(x.insurer)}): ${when(x).replace(/^It starts/, "starts")}</li>`).join("")}</ul>
<p class="note">Listed alphabetically by insurer. We do not rank plans.</p>
<h2>Before the papers go missing</h2>
<p>Check your policy’s notice deadlines and which records the insurer wants for earlier eligible stays, even ones that paid ₹0.</p>`);
}

export function answerPages(): Page[] {
  return [zeroPage(), ...POLICIES.map(planPage)];
}

export function sitemap(): string {
  const urls = ["", ...answerPages().map((p) => p.path)].map((u) => `<url><loc>${SITE}${u}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
