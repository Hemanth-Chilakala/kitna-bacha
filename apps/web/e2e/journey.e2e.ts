import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
const toExample = (page: Page) => page.getByRole("button", { name: "Skip to the calculator" }).click();
const personal = async (page: Page) => { await toExample(page); await page.locator(".mode-bar").getByRole("button", { name: "Work out my own" }).click(); };
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sim = (page: Page) => page.locator(".sim");
const field = (page: Page, name: string | RegExp) => sim(page).getByLabel(name, { exact: typeof name === "string" });
const pick = (page: Page, group: string | RegExp, option: string | RegExp) =>
  sim(page).getByRole("group", { name: group }).getByRole("radio", { name: option, exact: typeof option === "string" }).check();

test("opening question reveals both balances", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 2, name: /Your super top-up paid ₹0 on your last hospital bill/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "₹3 lakh", exact: true })).toBeInViewport();
  await expect(page).toHaveTitle(/How much could my super top-up pay on the next bill/);
  await axe(page);
  await page.getByRole("button", { name: "₹1 lakh", exact: true }).click();
  await expect(page.locator(".q-verdict")).toContainText("The super top-up pays ₹2,50,000");
  await page.getByRole("button", { name: "Take away the March bill" }).click();
  await expect(page.locator(".q-verdict")).toContainText("₹1,00,000");
  await expect(page.locator(".opening").getByText("Check your policy’s notice deadlines")).toBeVisible();
  await expect(page.locator(".opening").getByRole("button", { name: "Work out my own" })).toBeVisible();
  await axe(page);
  await noSideScroll(page);
  await expect(page.locator(".foot")).toContainText("Calculations run in your browser. We do not collect your entries.");
  await expect(page.locator(".foot")).toContainText("no calculation server");
});

test("example: moving a stay across the anniversary by keyboard explains the change", async ({ page }) => {
  await page.goto("./");
  await toExample(page);
  await expect(page.locator(".example-badge")).toBeVisible();
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹2,00,000");
  await expect(sim(page).locator(".written-date").first()).toHaveText("1 Feb 2026");
  await expect(page.locator(".heart legend")).toContainText("since 1 Feb 2026");
  await page.getByRole("slider", { name: /^Stay 2/ }).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("PageUp");
  // Stay 1 has no discharge date and a later stay is now in a later policy year: we ask how it ended.
  await page.locator(".stay").first().getByRole("group", { name: /Did this stay end before 1 Feb 2027/ }).getByRole("radio", { name: "Yes", exact: true }).check();
  await expect(page.locator(".changed")).toContainText("from policy year 1 to policy year 2");
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹1,50,000");
  await page.locator(".pay-big").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("page 3");
  await expect(dialog).toContainText("We use the admission date to choose the policy year.");
  await expect(dialog.locator("blockquote").first()).toBeVisible();
  await axe(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
test("a stay across an anniversary gives cannot say; a stay after the next bill is flagged", async ({ page }) => {
  await page.goto("./");
  await toExample(page);
  const stay2 = page.locator(".stay").nth(1);
  await stay2.getByLabel(/Went home/).fill("2027-02-05");
  await stay2.getByLabel(/Admitted/).fill("2027-01-25");
  await expect(stay2).toContainText("This stay is after the bill you are asking about, so it is not counted.");
  await expect(stay2.locator(".pay-btn")).toContainText("Cannot say");
  await expect(stay2).toContainText("across the policy anniversary");
  await field(page, "Admission date").fill("2027-03-01");
  // The next bill moved into the next policy year: the earlier-stays answer must be given again.
  await expect(page.locator(".recheck")).toContainText("since 1 Feb 2027");
  await expect(page.locator(".sim-side .pay-val")).toHaveCount(0);
  await pick(page, /Has anyone covered by this policy/, "Yes");
  await page.locator(".stay").first().getByRole("group", { name: /Did this stay end before/ }).getByRole("radio", { name: "Yes", exact: true }).check();
  await expect(page.locator(".sim-side .pay-val")).toHaveText("Cannot say");
});
test("a stay with no discharge date is asked how it ended; No and Not sure mean it may cross", async ({ page }) => {
  await page.goto("./");
  await toExample(page);
  const stay2 = page.locator(".stay").nth(1);
  await stay2.getByLabel(/Admitted/).fill("2027-01-10");
  await expect(page.locator(".waiting")).toContainText("did stay 2 end before 1 Feb 2027");
  const q = stay2.getByRole("group", { name: /Did this stay end before 1 Feb 2027/ });
  await q.getByRole("radio", { name: "Not sure", exact: true }).check();
  await expect(stay2.locator(".pay-btn")).toContainText("Cannot say");
  await q.getByRole("radio", { name: "No", exact: true }).check();
  await expect(stay2.locator(".pay-btn")).toContainText("Cannot say");
  await q.getByRole("radio", { name: "Yes", exact: true }).check();
  await expect(stay2.locator(".pay-btn")).not.toContainText("Cannot say");
  await expect(stay2.getByLabel(/Went home/)).toHaveValue("");
  // Moving the stay to another anniversary clears the answer.
  await stay2.getByLabel(/Admitted/).fill("2028-01-10");
  await expect(stay2.getByRole("group", { name: /Did this stay end before 1 Feb 2028/ }).getByRole("radio", { checked: true })).toHaveCount(0);
});

test("HDFC, January start: a December stay with no discharge date is asked about, at any distance", async ({ page }) => {
  await page.goto("./");
  await personal(page);
  await sim(page).getByRole("radio", { name: /HDFC ERGO/ }).check();
  await field(page, "Policy start date").fill("2026-01-01");
  await field(page, /^Deductible/).selectOption("200000");
  await field(page, /^Base cover/).selectOption("800000");
  await pick(page, /above the age of 80/, "No");
  await field(page, "Eligible amount of the next bill").fill("300000");
  await field(page, "Admission date").fill("2027-02-10");
  await expect(page.locator(".assume")).toContainText("We assume the patient goes home before 1 Jan 2028");
  await expect(page.locator(".heart legend")).toContainText("since 1 Jan 2027");
  await pick(page, /Has anyone covered by this policy/, "Yes");
  await page.locator(".stay").first().getByLabel(/Admitted/).fill("2026-12-01");
  await page.locator(".stay").first().getByLabel("Eligible amount").fill("150000");
  await expect(page.locator(".sim-side .pay-val")).toHaveCount(0);
  const q = page.locator(".stay").first().getByRole("group", { name: /Did this stay end before 1 Jan 2027/ });
  await q.getByRole("radio", { name: "Yes", exact: true }).check();
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹1,00,000");
  await q.getByRole("radio", { name: "No", exact: true }).check();
  await expect(page.locator(".sim-side .pay-val")).toHaveText("Cannot say");
  await q.getByRole("radio", { name: "Yes", exact: true }).check();
  // The next bill far from its anniversary: we assume, and the visitor can say otherwise.
  await page.getByRole("button", { name: "Say otherwise" }).click();
  await sim(page).getByRole("group", { name: /Will the patient still be in hospital on 1 Jan 2028/ }).getByRole("radio", { name: "Not sure", exact: true }).check();
  await expect(page.locator(".sim-side .pay-val")).toHaveText("Cannot say");
  const link = await page.getByLabel("Link").inputValue();
  const other = await page.context().newPage();
  await other.goto(link);
  await expect(other.locator(".sim-side .pay-val")).toHaveText("Cannot say");
  await expect(other.getByRole("group", { name: /Will the patient still be in hospital/ }).getByRole("radio", { name: "Not sure", exact: true })).toBeChecked();
});
test("work out my own starts empty and follows the questions; SBI Pro length changes the answer", async ({ page }) => {
  await page.goto("./");
  await personal(page);
  await expect(page.locator(".waiting")).toContainText("Choose the policy.");
  await expect(page.locator(".stay")).toHaveCount(0);
  await expect(page.locator(".sim-side .pay-val")).toHaveCount(0);
  await expect(page.locator(".share")).toContainText("Sharing is off until there is a result.");
  await expect(page.locator(".heart legend")).toContainText("since the deductible last started again");
  await axe(page);
  await sim(page).getByRole("radio", { name: /HDFC ERGO/ }).check();
  await sim(page).getByRole("radio", { name: /SBI General · Pro/ }).check();
  await expect(page.locator(".stay")).toHaveCount(0);
  await expect(page.locator(".waiting")).toContainText("how long is your policy period");
  await pick(page, "How long is your policy period?", "2 years");
  await field(page, "Policy start date").fill("2024-01-01");
  await field(page, /^Deductible/).fill("200000");
  await field(page, /^Base cover/).fill("500000");
  await field(page, "Eligible amount of the next bill").fill("300000");
  await field(page, "Admission date").fill("2026-01-01");
  await expect(page.locator(".heart legend")).toContainText("since 1 Jan 2026");
  await pick(page, /Has anyone covered by this policy/, "Yes");
  await page.locator(".stay").first().getByLabel(/Admitted/).fill("2025-02-10");
  await page.locator(".stay").first().getByLabel("Eligible amount").fill("150000");
  await page.locator(".stay").first().getByRole("group", { name: /Did this stay end before 1 Jan 2026/ }).getByRole("radio", { name: "Yes", exact: true }).check();
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹1,00,000");
  await expect(page.locator(".panel-when")).toContainText("2-year policy");
  // A 3-year policy puts the next bill in the period that began in 2024: the question must be answered again.
  await pick(page, "How long is your policy period?", "3 years");
  await expect(page.locator(".recheck")).toContainText("since 1 Jan 2024");
  await expect(page.locator(".sim-side .pay-val")).toHaveCount(0);
  await pick(page, /Has anyone covered by this policy/, "Yes");
  await expect(page.locator(".stay")).toHaveCount(1);
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹2,50,000");
  await axe(page);
  const link = await page.getByLabel("Link").inputValue();
  expect(JSON.parse(Buffer.from(link.split("#s=")[1]!, "base64url").toString()).y).toBe(3);
  await page.goto(link);
  await page.reload();
  await expect(page.locator(".notice")).toContainText("shared link");
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹2,50,000");
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.locator(".waiting")).toContainText("Choose the policy.");
  expect(page.url()).not.toContain("#s=");
});

test("a shared link asks about the same period on any day", async ({ browser }) => {
  const make = await browser.newPage();
  await make.goto("http://127.0.0.1:4174/");
  await make.getByRole("button", { name: "Skip to the calculator" }).click();
  const link = await make.getByLabel("Link").inputValue();
  await make.close();
  const seen: string[] = [];
  for (const day of ["2026-06-01T10:00:00", "2031-03-15T10:00:00"]) {
    const page = await browser.newPage();
    await page.clock.setFixedTime(new Date(day));
    await page.goto(link);
    seen.push((await page.locator(".heart legend").textContent())!);
    await expect(page.locator(".sim-side .pay-val")).toHaveText("₹2,00,000");
    await page.close();
  }
  expect(seen[0]).toContain("since 1 Feb 2026");
  expect(seen[1]).toBe(seen[0]);
});
test("not sure about earlier stays: an estimate for none, how high, and that it could be lower", async ({ page }) => {
  await page.goto("./");
  await personal(page);
  await sim(page).getByRole("radio", { name: /HDFC ERGO/ }).check();
  await field(page, "Policy start date").fill("2026-02-01");
  await field(page, /^Deductible/).selectOption("200000");
  await field(page, /^Base cover/).selectOption("800000");
  await pick(page, /above the age of 80/, "No");
  await field(page, "Eligible amount of the next bill").fill("300000");
  await field(page, "Admission date").fill("2026-08-14");
  await pick(page, /Has anyone covered by this policy/, "Not sure");
  const sentence = "With no earlier stays the estimate is ₹1,00,000. If the deductible is already met and cover remains, it could be ₹3,00,000. Earlier payouts could also leave less cover, even none.";
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹1,00,000");
  await expect(page.locator(".sim-side .pay-label")).toContainText("With no earlier stays");
  await expect(page.locator(".if-earlier")).toHaveText(sentence);
  await expect(page.locator("[aria-live=polite][aria-atomic=true]").last()).toHaveText(sentence, { timeout: 3000 });
  await page.locator(".stay, .heart").first().scrollIntoViewIfNeeded();
  if ((page.viewportSize()?.width ?? 1280) < 960) await expect(page.locator(".dock")).toContainText("with no earlier stays ₹1,00,000; up to ₹3,00,000; earlier payouts could make it less, even ₹0");
  await pick(page, /above the age of 80/, "Yes");
  await expect(page.locator(".stop")).toContainText("10% co-payment");
  await expect(page.locator(".sim-side .pay-val")).toHaveCount(0);
});
test("an amount that does not validate pauses the result and sharing", async ({ page }) => {
  await page.goto("./");
  await toExample(page);
  await expect(page.locator(".sim-side .pay-val")).toHaveText("₹2,00,000");
  await field(page, "Eligible amount of the next bill").fill("12abc");
  await expect(page.locator(".waiting")).toContainText("Fix the eligible amount of the next bill above to see the result.");
  await expect(page.locator(".pay-val")).toHaveCount(0);
  await expect(page.locator(".dock")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Make a card image" })).toHaveCount(0);
  await field(page, "Eligible amount of the next bill").fill("0");
  await expect(page.locator(".waiting")).toContainText("Fix the eligible amount");
  await field(page, "Eligible amount of the next bill").fill("200000");
  await expect(page.locator(".pay-val")).toHaveText("₹2,00,000");
});

test("other super top-ups: no answers chosen, both readings when not sure, and the per-bill case", async ({ page, context }) => {
  await page.goto("./");
  await personal(page);
  await sim(page).getByRole("radio", { name: /Other super top-ups/ }).check();
  for (const g of ["How long is the policy period?", "How does the deductible count bills?"])
    await expect(sim(page).getByRole("group", { name: g }).getByRole("radio", { checked: true })).toHaveCount(0);
  await pick(page, "How long is the policy period?", "3 years");
  await pick(page, "When does the deductible start again?", "I’m not sure");
  await pick(page, "How does the deductible count bills?", /It adds up all the bills/);
  await field(page, "Policy start date").fill("2026-02-01");
  await field(page, /^Deductible/).fill("200000");
  await field(page, /^Base cover/).fill("800000");
  await field(page, "Eligible amount of the next bill").fill("200000");
  await field(page, "Admission date").fill("2027-04-01");
  await expect(page.locator(".heart legend")).toContainText("since 1 Feb 2027 (or since 1 Feb 2026)");
  await pick(page, /Has anyone covered by this policy/, "Yes");
  await page.locator(".stay").first().getByLabel(/Admitted/).fill("2026-05-01");
  await page.locator(".stay").first().getByLabel("Eligible amount").fill("200000");
  await page.locator(".stay").first().getByRole("group", { name: /Did this stay end before/ }).getByRole("radio", { name: "Yes", exact: true }).check();
  const panel = page.locator(".panel");
  await expect(panel.locator(".result-label")).toHaveText(["If it starts again every policy year", "If it starts again once every 3 years"]);
  await expect(panel.locator(".pay-val")).toHaveText(["₹0", "₹2,00,000"]);
  await expect(panel).not.toContainText(/HDFC|SBI|Care/);
  await expect(page.locator(".stay").first().locator(".stay-bar-label")).toHaveCount(2);
  await axe(page);
  await page.locator(".stay").first().locator(".pay-btn").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".result-label")).toHaveCount(2);
  await expect(dialog).toContainText("From your answers, not checked against a document");
  await expect(dialog.locator("blockquote")).toHaveCount(0);
  await page.keyboard.press("Escape");

  const link = await page.getByLabel("Link").inputValue();
  const body = JSON.parse(Buffer.from(link.split("#s=")[1]!, "base64url").toString());
  expect(body.a).toEqual([3, "u", "a"]);
  const other = await context.newPage();
  await other.goto(link);
  await expect(other.locator(".panel .result-label")).toHaveCount(2);
  for (const bad of [{ ...body, x: 1 }, { ...body, a: [4, "u", "a"] }, { ...body, a: [3, "maybe", "a"] }, { ...body, v: 2 }]) {
    await other.goto(`./#s=${b64url(bad)}`);
    await other.reload();
    await expect(other.locator(".notice")).toContainText(bad.v === 2 ? "earlier version" : "could not be read");
  }

  await pick(page, "How does the deductible count bills?", /applies to each bill on its own/);
  await expect(page.locator(".stop")).toContainText("earlier payouts can still use up the cover");
  await expect(page.locator(".pay-val")).toHaveCount(0);
});
test("same bill, two plans matches the printed table and shows the reset clause", async ({ page }) => {
  await page.goto("./");
  const two = page.locator(".two");
  await expect(two).toContainText("Every payout above matches the insurer’s printed table");
  await expect(two).toContainText("₹5,00,000");
  await expect(two).toContainText("₹7,00,000");
  await two.getByRole("button", { name: /Why Pro pays ₹2,00,000/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("A new policy year began, but this deductible runs for the whole policy period, so it did not start again.");
  await expect(dialog).toContainText("page 20");
  await expect(dialog).toContainText("3-year policy");
  await axe(page);
  await page.keyboard.press("Escape");
  await two.getByRole("button", { name: /Why Plus pays ₹0/ }).click();
  await expect(dialog).not.toContainText("did not start again");
  await expect(dialog).toContainText("so the deductible started again");
  await page.keyboard.press("Escape");
  await two.getByRole("button", { name: "Open Pro in the calculator" }).click();
  await expect(page.locator(".example-badge")).toBeVisible();
  await expect(sim(page).getByRole("radio", { name: "3 years", exact: true })).toBeChecked();
});

test("many stays on one day never overlap on the timeline", async ({ page }) => {
  await page.goto("./");
  await toExample(page);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Add another stay" }).click();
  const stays = page.locator(".stay");
  for (let i = 0; i < 5; i++) {
    await stays.nth(i).getByLabel(/Admitted/).fill("2026-06-01");
    await stays.nth(i).getByLabel("Eligible amount").fill("10000");
  }
  const boxes = await page.getByRole("slider").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
  expect(boxes).toHaveLength(5);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i]!, boxes[j]!];
    const overlap = a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!;
    expect(overlap).toBe(false);
  }
});

test("320 px wide and 200% text: nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("./");
  await noSideScroll(page);
  await toExample(page);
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
  await toExample(page);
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

test("on a phone the summary bar stays on screen while editing, in exact rupees", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:4174/");
  await toExample(page);
  await page.getByRole("heading", { name: "Earlier hospital stays" }).scrollIntoViewIfNeeded();
  await expect(page.locator(".dock")).toBeVisible();
  await expect(page.locator(".dock")).toContainText("₹2,00,000");
  await expect(page.locator(".dock")).toContainText("deductible left");
  // Plan descriptions stay available to screen readers even when hidden on small screens.
  await expect(page.locator(".sim").getByRole("radio", { name: /HDFC ERGO.*Medisure.*policy year/ })).toBeAttached();
  await ctx.close();
});

test("answer pages open without scripts, pass axe, fit 320 px and lead to an empty calculator", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ["zero-rupee-claim", "sbi-super-top-up-pro", "hdfc-medisure-super-top-up", "care-supreme-enhance-plan-a", "sbi-super-top-up-plus"]) {
    await page.goto(`./answers/${path}/`);
    await expect(page.locator("h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page.getByRole("link", { name: "Work out my own next bill" }).click();
  await expect(page.getByRole("button", { name: "Work out my own" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".stay")).toHaveCount(0);
});
