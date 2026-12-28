import { expect, test, type Page } from "@playwright/test";

// The layout must hold whatever font the phone or PC falls back to.
const FALLBACKS = [null, ["DejaVu Sans", "DejaVu Serif"], ["Liberation Sans", "Liberation Serif"]] as const;

async function width(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth);
}

for (const pair of FALLBACKS) {
  test(`web fonts blocked${pair ? `, ${pair[0]}` : ""}: nothing scrolls sideways at 320 px`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 700 } });
    await ctx.route(/\.woff2$/, (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:4174/");
    if (pair) {
      await page.addStyleTag({ content: `:root { --sans: "${pair[0]}" !important; --serif: "${pair[1]}" !important; } body, button, input, select { font-family: "${pair[0]}" !important; }` });
    }
    expect(await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").length)).toBe(0);
    expect(await width(page)).toBeLessThanOrEqual(320);
    await page.getByRole("button", { name: "₹2.5 lakh", exact: true }).click();
    expect(await width(page)).toBeLessThanOrEqual(320);
    await page.locator(".opening").getByRole("button", { name: "Work out my own" }).click();
    expect(await width(page)).toBeLessThanOrEqual(320);
    await page.locator(".sim").getByRole("radio", { name: /Other super top-ups/ }).check();
    await page.locator(".sim").getByRole("radio", { name: "3 years", exact: true }).check();
    await page.locator(".sim").getByRole("radio", { name: "I’m not sure" }).check();
    expect(await width(page)).toBeLessThanOrEqual(320);
    await ctx.close();
  });
}

test("web fonts load from this site only and include the rupee sign", async ({ page }) => {
  const fontUrls: string[] = [];
  page.on("request", (r) => { if (r.resourceType() === "font") fontUrls.push(r.url()); });
  await page.goto("./");
  await page.evaluate(() => document.fonts.ready);
  expect(fontUrls.length).toBeGreaterThan(0);
  for (const u of fontUrls) expect(new URL(u).host).toBe("127.0.0.1:4174");
  expect(await page.evaluate(() => document.fonts.check('600 20px "KB Serif"', "₹"))).toBe(true);
});
