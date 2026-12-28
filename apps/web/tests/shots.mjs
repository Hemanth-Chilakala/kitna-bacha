// Screenshots for review: node tests/shots.mjs <baseUrl> <outDir>
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const [base = "http://127.0.0.1:4173/", out = "/tmp/shots"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const sizes = [{ name: "phone", width: 390, height: 844 }, { name: "desktop", width: 1280, height: 800 }];
for (const scheme of ["light", "dark"]) for (const s of sizes) {
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const shot = (n) => page.screenshot({ path: `${out}/${s.name}-${scheme}-${n}.png` });
  await page.goto(base);
  await shot("01-opening-before");
  if (scheme === "dark" && s.name === "desktop") { /* dark: only key screens */ }
  await page.getByRole("button", { name: "₹1 lakh", exact: true }).click();
  await page.getByRole("button", { name: "Take away the March bill" }).waitFor();
  await page.waitForTimeout(150);
  await shot("02-opening-after");
  await page.getByRole("button", { name: "Take away the March bill" }).click();
  await page.waitForTimeout(150);
  await shot("03-opening-without-march");
  await page.getByRole("button", { name: "Try it with your own bills" }).click();
  await page.waitForTimeout(300);
  await shot("04-simulator");
  const slider = page.getByRole("slider").nth(1);
  await slider.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("PageUp");
  await page.waitForTimeout(200);
  await page.locator(".changed").scrollIntoViewIfNeeded();
  await shot("05-moved-across-anniversary");
  await page.locator(".pay-big").click();
  await page.waitForTimeout(200);
  await shot("06-proof");
  await page.keyboard.press("Escape");
  await page.locator(".two").scrollIntoViewIfNeeded();
  await page.locator(".two").screenshot({ path: `${out}/${s.name}-${scheme}-07-two-plans.png` });
  await page.locator(".two").getByRole("button", { name: /Why Pro pays/ }).click();
  await page.waitForTimeout(200);
  await shot("07b-pro-working");
  await page.getByRole("dialog").evaluate((d) => d.querySelector(".steps .step:nth-child(2)")?.scrollIntoView());
  await shot("07c-pro-working-clause");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Make a card image" }).click();
  await page.locator(".card-preview").waitFor();
  await page.locator(".share").screenshot({ path: `${out}/${s.name}-${scheme}-08-share.png` });
  if (scheme === "light" && s.name === "desktop") {
    const b64 = await page.evaluate(() => {
      const img = document.querySelector(".card-preview");
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0); return c.toDataURL("image/png").split(",")[1];
    });
    await writeFile(`${out}/share-card.png`, Buffer.from(b64, "base64"));
  }
  await page.goto(base);
  await page.getByRole("button", { name: "Skip to the calculator" }).click();
  await page.getByRole("radio", { name: /Another super top-up/ }).check();
  await page.getByRole("radio", { name: "2 years", exact: true }).check();
  await page.getByRole("radio", { name: "Once every 2 years, when the policy period ends" }).check();
  await page.locator(".plans").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await shot("09-another-policy");
  await page.getByRole("radio", { name: "I’m not sure" }).check();
  await page.getByLabel("on", { exact: true }).fill("2027-04-01");
  await page.waitForTimeout(150);
  await page.locator(".panel").scrollIntoViewIfNeeded();
  await shot("10-another-policy-unsure");
  await page.locator(".panel").screenshot({ path: `${out}/${s.name}-${scheme}-11-unsure-panel.png` });
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  console.log(scheme, s.name, "scrollWidth", sw, errors.length ? errors : "no errors");
  await ctx.close();
}
{
  // Web fonts blocked and a wide fallback font, as on a machine without Noto.
  const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, reducedMotion: "reduce" });
  await ctx.route(/\.woff2$/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(base);
  await page.addStyleTag({ content: ':root{--sans:"DejaVu Sans"!important;--serif:"DejaVu Serif"!important} body,button,input,select{font-family:"DejaVu Sans"!important}' });
  await page.screenshot({ path: `${out}/fallback-fonts-320.png`, fullPage: false });
  console.log("fallback 320 scrollWidth", await page.evaluate(() => document.documentElement.scrollWidth));
  await ctx.close();
}
await browser.close();
