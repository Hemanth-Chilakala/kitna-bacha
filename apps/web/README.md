# Kitna Bacha? web app

The calculator at <https://hemanth-chilakala.github.io/kitna-bacha/>. A static site built with Vite, React and TypeScript.
It works from any sub-path, needs no server and has no login.

## Run, test, build

All commands from the repository root unless noted.

```sh
npm ci                                  # once
npm run dev -w @kitna-bacha/web         # local server with reload
npm run build -w @kitna-bacha/web       # typecheck, then static files in apps/web/dist
npm run preview -w @kitna-bacha/web     # serve the build on http://127.0.0.1:4173/

cd apps/web && npx playwright test      # smoke and accessibility tests on the build
```

The browser tests start their own preview server, so build first. They use the installed Google Chrome
(`CHROME_PATH`, default `/usr/bin/google-chrome`) and check the main journey, the share link, "cannot say",
the example and personal modes, the SBI Pro policy length, invalid input, "other super top-ups", axe (WCAG 2.1 A and AA) in light and dark, 320 px width, 200% text,
reduced motion, touch dragging, and the printed SBI example.

`node tests/shots.mjs <url> <folder>` takes the review screenshots. `node scripts/images.mjs` redraws
`public/og.png` and the PNG icons from `scripts/og.html`.

## Where things live

- `src/engine-adapter.ts`: the only file that imports the engine (`packages/engine`) and the policy data (`data/`).
- `src/draft.ts`: what the form holds (raw text as typed), the one validator used by the form, the result and the
  share-link decoder, and the codec. `src/compute.ts` runs the engine on a draft the validator accepts.
- `src/ui/Bar.tsx`: the bar with a gate in it, used everywhere, including the share card (`src/card.ts`).

## Fonts

Anek by Ek Type, an Indian type foundry: Anek Latin (400 to 800, 25 KB) and the few Anek Devanagari letters the name
needs (4 KB), self-hosted as woff2 subsets in `src/fonts/` with `font-display: swap`. Licence: SIL Open Font License
1.1, in `src/fonts/OFL.txt` and shipped as `fonts/OFL.txt`. The Latin subset holds Basic Latin, the punctuation the
text uses and the rupee sign (U+20B9); `scripts/fonts.sh` rebuilds both and records the source files' hashes.
The layout is tested with the web fonts blocked and with wide fallback fonts (`e2e/fonts.e2e.ts`).

## What is stored and sent

Calculations run in your browser. We do not collect your entries. A share link contains your answers, amounts and
hospital dates, including age and hospital-stay answers. Anyone with it can read them. There is no calculation
server, no analytics, no cookies and no third-party request. GitHub Pages serves the files and, like any web host,
sees the usual request details. The built page carries a Content Security Policy with `connect-src 'none'`, which
blocks scripted requests.

- The only thing kept between visits is your light or dark choice, in `localStorage` under `kb-theme`.
- A share link holds: example or your own; the plan (and the policy length for SBI Pro); for other super top-ups,
  your answers about the rules; the start date, base cover and deductible; your answers to the age question (HDFC)
  and the earlier-stays question; each stay's dates, eligible amount and still-in-hospital answer; and the next bill.
  No name or other personal detail. It sits after `#`, which browsers do not send to the web server.
  Links are checked by the same validator as the form; anything unexpected is refused. Links made by
  earlier versions (1 and 2) are refused with a message asking you to enter the details again.
- The share image is drawn in the browser and leaves only if you share or download it yourself.

Results are calculations from the insurers' published wording, or from your answers, on eligible amounts and base
cover only. They are not advice and not a promise of payment.
