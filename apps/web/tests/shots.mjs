// Review screenshots: node tests/shots.mjs <baseUrl> <outDir>. Writes LIST.txt describing each file.
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const [base = "http://127.0.0.1:4173/", out = "/tmp/shots"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" });
const list = new Map();
const sizes = [{ name: "phone", width: 390, height: 844 }, { name: "desktop", width: 1280, height: 800 }];

for (const scheme of ["light", "dark"]) for (const s of sizes) {
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const shot = async (n, what, el) => {
    list.set(n, what);
    const path = `${out}/${s.name}-${scheme}-${n}.png`;
    await page.waitForTimeout(150);
    if (el) await page.locator(el).first().screenshot({ path }); else await page.screenshot({ path });
  };
  const sim = page.locator(".sim");
  const pick = (group, option) => sim.getByRole("group", { name: group }).getByRole("radio", { name: option, exact: typeof option === "string" }).check();
  const lbl = (name) => sim.getByLabel(name, { exact: typeof name === "string" });
  const personal = async () => { await page.goto(base); await page.getByRole("button", { name: "Skip to the calculator" }).click(); await page.locator(".mode-bar").getByRole("button", { name: "Work out my own" }).click(); };
  const top = () => page.locator(".sim .sec-head").scrollIntoViewIfNeeded();

  await page.goto(base);
  await shot("01-opening-before", "Opening question before answering: headline, the two eligible bills, four answers.");
  await page.getByRole("button", { name: "₹1 lakh", exact: true }).click();
  await page.getByRole("button", { name: "Take away the March bill" }).waitFor();
  await shot("02-opening-after", "After answering: the bar fills, the super top-up pays ₹2,50,000 in August.");
  await page.getByRole("button", { name: "Take away the March bill" }).click();
  await shot("03-opening-without-march", "Without the March bill it pays ₹1,00,000; our suggestion about telling the insurer.");

  await page.locator(".opening").getByRole("button", { name: "Explore the example" }).click();
  await page.waitForTimeout(300);
  await shot("04-example", "Calculator in example mode: Example label, mode buttons, result panel (first on phones).");
  await page.locator(".heart").scrollIntoViewIfNeeded();
  await shot("05-example-heart", "The earlier-stays question (step 4) with its date range, timeline and admission-date note.");
  await page.getByRole("slider", { name: /^Stay 2/ }).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("PageUp");
  await page.locator(".changed").scrollIntoViewIfNeeded();
  await shot("06-moved-across-anniversary", "Stay 2 moved by keyboard into policy year 2: what changed and why.");
  await page.locator(".pay-big").click();
  await shot("07-proof", "Working for the next bill: policy year, admission-date note, deductible left, quoted clauses.");
  await page.keyboard.press("Escape");

  await personal();
  await top();
  await shot("08-personal-empty", "Work out my own: empty, no plan chosen, no result yet, sharing off.");
  await sim.getByRole("radio", { name: /SBI General · Pro/ }).check();
  await lbl("Policy start date").fill("2024-01-01");
  await lbl(/^Deductible/).fill("200000");
  await lbl(/^Base cover/).fill("500000");
  await pick(/Has anyone covered by this policy/, "Yes");
  await page.locator(".stay").first().getByLabel(/Admitted/).fill("2025-02-10");
  await page.locator(".stay").first().getByLabel("Eligible amount").fill("150000");
  await lbl("Eligible amount of the next bill").fill("300000");
  await lbl("Admission date").fill("2026-01-01");
  await top();
  await shot("09-pro-length-asked", "SBI Pro chosen, everything filled except the policy length: no result until answered.");
  await pick("How long is your policy period?", "2 years");
  await page.locator(".panel").scrollIntoViewIfNeeded();
  await shot("10-pro-2-year", "SBI Pro, 2-year policy: the next bill gets ₹1,00,000 (the deductible started again).");
  await pick("How long is your policy period?", "3 years");
  await page.locator(".panel").scrollIntoViewIfNeeded();
  await shot("11-pro-3-year", "SBI Pro, 3-year policy, same bills: ₹2,50,000.");
  await page.getByRole("button", { name: "Make a card image" }).click();
  await page.locator(".card-preview").waitFor();
  await shot("12-share", "Share panel with the privacy line, link and generated card.", ".share");
  if (scheme === "light" && s.name === "desktop") {
    const b64 = await page.evaluate(() => {
      const img = document.querySelector(".card-preview");
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0); return c.toDataURL("image/png").split(",")[1];
    });
    await writeFile(`${out}/share-card.png`, Buffer.from(b64, "base64"));
  }

  await personal();
  await sim.getByRole("radio", { name: /HDFC ERGO/ }).check();
  await lbl("Policy start date").fill("2026-02-01");
  await lbl(/^Deductible/).selectOption("200000");
  await lbl(/^Base cover/).selectOption("800000");
  await pick(/above the age of 80/, "No");
  await pick(/Has anyone covered by this policy/, "Not sure");
  await lbl("Eligible amount of the next bill").fill("300000");
  await lbl("Admission date").fill("2026-08-14");
  await page.locator(".panel").scrollIntoViewIfNeeded();
  await shot("13-earlier-not-sure", "Earlier stays “Not sure”: result for none, and how high it could go (₹3,00,000).");
  await lbl("Eligible amount of the next bill").fill("3,00,0x0");
  await page.locator(".panel").scrollIntoViewIfNeeded();
  await shot("14-invalid-paused", "A typed amount that does not validate: result paused, no old answer, sharing off.");
  await lbl("Eligible amount of the next bill").fill("300000");
  await pick(/above the age of 80/, "Yes");
  await page.locator(".stop").scrollIntoViewIfNeeded();
  await shot("15-hdfc-over-80", "HDFC, patient above 80: no amount, with the co-payment reason (wording p.15).");
  await pick(/above the age of 80/, "No");
  await lbl("Admission date").fill("2027-01-20");
  await sim.getByRole("group", { name: /still be in hospital/ }).scrollIntoViewIfNeeded();
  await shot("16-still-in-hospital", "Next bill within 30 days of the anniversary: asks if the patient will still be in hospital.");

  await personal();
  await sim.getByRole("radio", { name: /Other super top-ups/ }).check();
  await pick("How long is the policy period?", "3 years");
  await pick("When does the deductible start again?", "I’m not sure");
  await pick("How does the deductible count bills?", /It adds up all the bills/);
  await lbl("Policy start date").fill("2026-02-01");
  await lbl(/^Deductible/).fill("200000");
  await lbl(/^Base cover/).fill("800000");
  await pick(/Has anyone covered by this policy/, "Yes");
  await page.locator(".stay").first().getByLabel(/Admitted/).fill("2026-05-01");
  await page.locator(".stay").first().getByLabel("Eligible amount").fill("200000");
  await lbl("Eligible amount of the next bill").fill("200000");
  await lbl("Admission date").fill("2027-04-01");
  await page.locator(".panel").scrollIntoViewIfNeeded();
  await shot("17-other-unsure", "Other super top-ups, not sure when the deductible restarts: both readings, ₹0 and ₹2,00,000.");
  if (s.name === "phone") {
    await page.locator(".stay").first().scrollIntoViewIfNeeded();
    await shot("18-dock-two-readings", "Phone dock while editing: both readings, exact rupees.");
  }
  await pick("How does the deductible count bills?", /applies to each bill/);
  await page.locator(".stop").scrollIntoViewIfNeeded();
  await shot("19-per-bill", "Per-bill deductible: plain top-up explanation, no result.");

  await page.goto(base);
  await page.locator(".two").scrollIntoViewIfNeeded();
  await shot("20-two-plans", "Same bill, two plans: SBI's printed example, Plus ₹0 and Pro ₹2 lakh, matches page 20.", ".two");
  await page.locator(".two").getByRole("button", { name: /Why Pro pays/ }).click();
  await page.getByRole("dialog").evaluate((d) => d.querySelector(".steps .step:nth-child(2)")?.scrollIntoView());
  await shot("21-pro-working", "Pro's third bill: the deductible did not start again, with its clauses.");
  await page.keyboard.press("Escape");

  console.log(scheme, s.name, "scrollWidth", await page.evaluate(() => document.documentElement.scrollWidth), errors.length ? errors : "no errors");
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, reducedMotion: "reduce" });
  await ctx.route(/\.woff2$/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(base);
  await page.addStyleTag({ content: ':root{--sans:"DejaVu Sans"!important;--serif:"DejaVu Serif"!important} body,button,input,select{font-family:"DejaVu Sans"!important}' });
  await page.screenshot({ path: `${out}/fallback-fonts-320.png` });
  console.log("fallback 320 scrollWidth", await page.evaluate(() => document.documentElement.scrollWidth));
  await ctx.close();
}
await browser.close();
const lines = [...list].map(([n, w]) => `{phone,desktop}-{light,dark}-${n}.png  ${w}`);
lines.push("share-card.png  The card image the app draws (SBI Pro, 3-year policy, forecast date).");
lines.push("fallback-fonts-320.png  320 px, web fonts blocked, DejaVu fonts: no sideways scroll.");
await writeFile(`${out}/LIST.txt`, lines.join("\n") + "\n");
