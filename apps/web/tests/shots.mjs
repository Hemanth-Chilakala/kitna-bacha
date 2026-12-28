// Screenshots for visual review: node tests/shots.mjs <baseUrl> <outDir> [tag]
import { chromium } from "@playwright/test";
const [base = "http://127.0.0.1:4173/", out = "/tmp/shots", tag = "r"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
for (const scheme of ["light", "dark"]) {
  for (const width of [360, 768, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(base);
    await page.screenshot({ path: `${out}/${tag}-${width}-${scheme}-1top.png` });
    await page.getByRole("button", { name: "₹1 lakh", exact: true }).click();
    await page.getByRole("button", { name: "Take away the March bill" }).waitFor();
    await page.locator(".opening").screenshot({ path: `${out}/${tag}-${width}-${scheme}-2quiz.png` });
    await page.screenshot({ path: `${out}/${tag}-${width}-${scheme}-3full.png`, fullPage: true });
    await page.locator(".pay-big").click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/${tag}-${width}-${scheme}-4proof.png` });
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    console.log(scheme, width, "scrollWidth", sw);
    await ctx.close();
  }
}
await browser.close();
