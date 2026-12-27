import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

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

// Relative base: the built files work from any sub-path, such as /kitna-bacha/ on GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react(), csp()],
  build: { target: "es2020", assetsInlineLimit: 0 },
});
