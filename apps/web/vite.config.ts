import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { answerPages, sitemap, SITE } from "./src/answers.ts";

// Strict policy for the built site only (the dev server needs inline scripts).
// connect-src 'none': the page cannot send anything it is given.
const CSP =
  "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; " +
  "script-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'self'; object-src 'none'";

const csp = (): Plugin => ({
  name: "kb-csp",
  apply: "build",
  transformIndexHtml: (html) =>
    html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

/** The plain question-and-answer pages, a sitemap and robots.txt, next to the app. */
const answers = (): Plugin => ({
  name: "kb-answers",
  apply: "build",
  generateBundle() {
    for (const p of answerPages()) this.emitFile({ type: "asset", fileName: `${p.path}index.html`, source: p.html });
    // The answer pages have no build step of their own, so their font needs a fixed address.
    this.emitFile({ type: "asset", fileName: "fonts/AnekLatin.woff2", source: readFileSync(new URL("./src/fonts/AnekLatin.woff2", import.meta.url)) });
    this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap() });
    this.emitFile({ type: "asset", fileName: "robots.txt", source: `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n` });
  },
});

// Relative base: the built files work from any sub-path, such as /kitna-bacha/ on GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react(), csp(), answers()],
  build: { target: "es2020", assetsInlineLimit: 0 },
});
