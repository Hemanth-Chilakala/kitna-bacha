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
the policy-from-answers choice, axe (WCAG 2.1 A and AA) in light and dark, 320 px width, 200% text,
reduced motion, touch dragging, and the printed SBI example.

`node tests/shots.mjs <url> <folder>` takes the review screenshots. `node scripts/images.mjs` redraws
`public/og.png` and the PNG icons from `scripts/og.html`.

## Where things live

- `src/engine-adapter.ts`: the only file that imports the engine (`packages/engine`) and the policy data (`data/`).
- `src/scenario.ts`: page state, the "Another super top-up" answers, and the share-link codec.
- `src/ui/Bar.tsx`: the bar with a gate in it, used everywhere, including the share card (`src/card.ts`).

## Fonts

Noto Sans (400, 600, 700) and Noto Serif (600, 700, italic 400), self-hosted as woff2 subsets in `src/fonts/`
(43 KB in total), with `font-display: swap`. Licence: SIL Open Font License 1.1, in `src/fonts/OFL.txt` and shipped
as `fonts/OFL.txt`. The subsets hold Basic Latin, the punctuation the text uses and the rupee sign (U+20B9);
`scripts/fonts.sh` rebuilds them and records the source files' hashes. Devanagari (कितना बचा?) uses the system
font. The layout is tested with the web fonts blocked and with wide fallback fonts (`e2e/fonts.e2e.ts`).

## What is stored and sent

Nothing you type leaves the browser. There is no server, no analytics, no cookies and no third-party request.
The built page carries a Content Security Policy with `connect-src 'none'`, so it cannot send data even by mistake.

- The only thing kept between visits is your light or dark choice, in `localStorage` under `kb-theme`.
- A share link holds the policy chosen, the cover and deductible amounts, the start date, each stay's dates and
  eligible amount, the next bill, and, for "Another super top-up", your three answers. No name or other personal
  detail. It is in the part of the address after `#`, which browsers do not send to the web server.
  Links are checked strictly when opened; anything unexpected is refused.
- The share image is drawn in the browser and leaves only if you share or download it yourself.

Results are calculations from the insurers' published wording, or from your answers, on eligible amounts.
They are not advice and not a promise of payment.
