import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
const toCalculator = (page: Page) => page.getByRole("button", { name: "Skip to the calculator" }).click();
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

test("opening question reveals both balances", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 2, name: /Insurance paid ₹0 on your last hospital bill/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "₹3 lakh", exact: true })).toBeInViewport();
  await axe(page);
  await page.getByRole("button", { name: "₹1 lakh", exact: true }).click();
  await expect(page.locator(".q-verdict")).toContainText("It pays ₹2,50,000");
  await page.getByRole("button", { name: "Take away the March bill" }).click();
  await expect(page.locator(".q-verdict")).toContainText("₹1,00,000");
  await expect(page.locator(".opening").getByText("Tell your super top-up insurer about every hospital stay")).toBeVisible();
  await axe(page);
  await noSideScroll(page);
});

test("moving a stay across the anniversary by keyboard explains the change", async ({ page }) => {
  await page.goto("./");
  await toCalculator(page);
  await expect(page.locator(".pay-val")).toHaveText("₹2,00,000");
  await page.getByRole("slider", { name: /^Stay 2/ }).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("PageUp");
  await expect(page.locator(".changed")).toContainText("from policy year 1 to policy year 2");
  await expect(page.locator(".pay-val")).toHaveText("₹1,50,000");
  await page.locator(".pay-big").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("page 3");
  await expect(dialog.locator("blockquote").first()).toBeVisible();
  await axe(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("a stay across an anniversary gives cannot say, with the reason", async ({ page }) => {
  await page.goto("./");
  await toCalculator(page);
  await page.getByLabel(/Went home/).nth(1).fill("2027-02-05");
  await page.getByLabel(/Admitted/).nth(1).fill("2027-01-25");
  await expect(page.locator(".stay").nth(1).locator(".pay-btn")).toContainText("Cannot say");
  await expect(page.locator(".stay").nth(1)).toContainText("across the policy anniversary");
  await page.getByLabel("on", { exact: true }).fill("2027-03-01");
  await expect(page.locator(".pay-val")).toHaveText("Cannot say");
});

test("another super top-up: answers, the unsure case, no quotes, and the share link", async ({ page, context }) => {
  await page.goto("./");
  await toCalculator(page);
  await page.getByRole("radio", { name: /Another super top-up/ }).check();
  await page.getByRole("radio", { name: "3 years", exact: true }).check();
  await page.getByRole("radio", { name: "I’m not sure" }).check();
  const panel = page.locator(".panel");
  await expect(panel.locator(".result-label")).toHaveText(["If it starts again every policy year", "If it starts again once every 3 years"]);
  await expect(panel).toContainText("Words to look for");
  await expect(panel).not.toContainText(/HDFC|SBI|Care/);
  await axe(page);
  await panel.locator(".pay-big").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("From your answers, not checked against a document");
  await expect(dialog.locator("blockquote")).toHaveCount(0);
  await page.keyboard.press("Escape");

  const link = await page.getByLabel("Link").inputValue();
  const body = JSON.parse(Buffer.from(link.split("#s=")[1]!, "base64url").toString());
  expect(Object.keys(body).sort()).toEqual(["a", "b", "c", "d", "n", "p", "s", "v"]);
  expect(body.a).toEqual([3, "u", "a"]);
  const other = await context.newPage();
  await other.goto(link);
  await expect(other.getByRole("radio", { name: /Another super top-up/ })).toBeChecked();
  await expect(other.getByRole("radio", { name: "I’m not sure" })).toBeChecked();
  await expect(other.locator(".panel .result-label")).toHaveCount(2);

  // Anything extra, or a wrong answer code, is refused.
  for (const bad of [{ ...body, x: 1 }, { ...body, a: [4, "u", "a"] }, { ...body, a: [3, "maybe", "a"] }]) {
    await other.goto(`./#s=${b64url(bad)}`);
    await other.reload();
    await expect(other.locator(".notice")).toContainText("could not be read");
  }

  await page.getByRole("radio", { name: /applies to each bill on its own/ }).check();
  await expect(page.locator(".stop")).toContainText("plain top-up");
  await expect(page.locator(".pay-val")).toHaveCount(0);
});

test("share link restores a known policy; a bad link is refused", async ({ page, context }) => {
  await page.goto("./");
  await toCalculator(page);
  await page.getByRole("radio", { name: /SBI General · Pro/ }).check();
  await page.getByRole("button", { name: "Make a card image" }).click();
  await expect(page.locator(".card-preview")).toBeVisible();
  const link = await page.getByLabel("Link").inputValue();
  const value = await page.locator(".pay-val").textContent();
  const other = await context.newPage();
  await other.goto(link);
  await expect(other.locator(".notice")).toContainText("shared link");
  await expect(other.getByRole("radio", { name: /SBI General · Pro/ })).toBeChecked();
  await expect(other.locator(".pay-val")).toHaveText(value!);
  await other.goto("./#s=eyJ2IjoxfQ");
  await other.reload();
  await expect(other.locator(".notice")).toContainText("could not be read");
});

test("same bill, two plans matches the printed table", async ({ page }) => {
  await page.goto("./");
  const two = page.locator(".two");
  await expect(two).toContainText("Every payout above matches the insurer’s printed table");
  await expect(two).toContainText("₹5,00,000");
  await expect(two).toContainText("₹7,00,000");
  await two.getByRole("button", { name: /Why Pro pays ₹2,00,000/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("A new policy year began, but this deductible runs for the whole policy period, so it did not start again.");
  await expect(dialog).toContainText("page 20");
  await expect(dialog.locator("blockquote").first()).toBeVisible();
  await axe(page);
  await page.keyboard.press("Escape");
  await two.getByRole("button", { name: /Why Plus pays ₹0/ }).click();
  await expect(dialog).not.toContainText("did not start again");
  await expect(dialog).toContainText("so the deductible started again");
});

test("320 px wide and 200% text: nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("./");
  await noSideScroll(page);
  await toCalculator(page);
  await noSideScroll(page);
  await page.setViewportSize({ width: 640, height: 800 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await noSideScroll(page);
});

test("reduced motion turns off the bar animation", async ({ browser }) => {
  for (const [reducedMotion, still] of [["reduce", true], ["no-preference", false]] as const) {
    const ctx = await browser.newContext({ reducedMotion });
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:4174/");
    const d = await page.locator(".fill").first().evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(d === "0s").toBe(still);
    await ctx.close();
  }
});

test("dragging a stay by touch moves it and does not scroll the page", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:4174/");
  await toCalculator(page);
  const dot = page.getByRole("slider", { name: /^Stay 1/ });
  await dot.scrollIntoViewIfNeeded();
  const before = await dot.getAttribute("aria-valuetext");
  const box = (await dot.boundingBox())!;
  const scrollBefore = await page.evaluate(() => scrollY);
  const cdp = await ctx.newCDPSession(page);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + i * 10, y: y - i * 6 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(dot).not.toHaveAttribute("aria-valuetext", before!);
  expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);
  await ctx.close();
});

test("the summary bar stays on screen while editing the calculator on a phone", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:4174/");
  await toCalculator(page);
  await page.getByRole("heading", { name: "Hospital stays" }).scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, 200));
  await expect(page.locator(".dock")).toBeVisible();
  await expect(page.locator(".dock")).toContainText("left before it pays");
  await ctx.close();
});
