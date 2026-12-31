// Renders scripts/og.html to public/og.png, public/apple-touch-icon.png and public/favicon-32.png.
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await page.goto(`file://${here("./og.html")}`);
await page.evaluate(() => document.fonts.ready);
await page.locator("#og").screenshot({ path: here("../public/og.png") });
await page.locator("#icon").screenshot({ path: here("../public/apple-touch-icon.png"), omitBackground: true });
const small = await browser.newPage({ viewport: { width: 200, height: 200 }, deviceScaleFactor: 32 / 180 });
await small.goto(`file://${here("./og.html")}`);
await small.locator("#icon").screenshot({ path: here("../public/favicon-32.png"), omitBackground: true });
await browser.close();
