import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

test("opening question reveals both balances", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 2, name: /paid you nothing/ })).toBeVisible();
  await axe(page);
  await page.getByRole("button", { name: "₹1 lakh", exact: true }).click();
  await expect(page.locator(".q-verdict")).toContainText("It pays ₹2,50,000");
  await page.getByRole("button", { name: "Take away the March bill" }).click();
  await expect(page.locator(".q-verdict")).toContainText("₹1,00,000");
  await expect(page.locator(".opening").getByText("Tell your super top-up insurer about every hospital stay")).toBeVisible();
  await axe(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("moving a stay across the anniversary by keyboard explains the change", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Skip to the calculator" }).click();
  await expect(page.locator(".pay-val")).toHaveText("₹2,00,000");
  const stay2 = page.getByRole("slider", { name: /^Stay 2/ });
  await stay2.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("PageUp");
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
  await page.getByRole("button", { name: "Skip to the calculator" }).click();
  await page.getByLabel(/Went home/).nth(1).fill("2027-01-05");
  await page.getByLabel(/Admitted/).nth(1).fill("2026-12-20");
  await expect(page.locator(".stay").nth(1).locator(".pay-btn")).toContainText("Cannot say");
  await expect(page.locator(".stay").nth(1)).toContainText("across the policy anniversary");
  await page.getByLabel("on", { exact: true }).fill("2027-02-01");
  await expect(page.locator(".pay-val")).toHaveText("Cannot say");
});

test("share link restores the scenario; a bad link is refused", async ({ page, context }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Skip to the calculator" }).click();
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
});
