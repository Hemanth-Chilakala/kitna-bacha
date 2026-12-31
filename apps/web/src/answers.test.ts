import { describe, expect, it } from "vitest";
import { answerPages, sitemap, threeCases } from "./answers.ts";
import { getPolicy, policyFor, POLICIES } from "./engine-adapter.ts";

describe("answer pages", () => {
  it("yearly deductible: the earlier bill helps in the same year and not after the anniversary", () => {
    // 2,00,000 deductible: 1,50,000 then 3,00,000.
    expect(threeCases(getPolicy("hdfc-medisure-super-top-up")!)).toMatchObject({ deductible: 200000, first: 150000, next: 300000, alone: 100000, same: 250000, after: 100000 });
  });
  it("SBI Pro: the earlier bill still helps in the next policy year, on 2 and 3-year policies", () => {
    for (const y of [2, 3] as const) expect(threeCases(policyFor("sbi-super-top-up-pro", y)!)).toMatchObject({ alone: 100000, same: 250000, after: 250000, afterTerm: 100000 });
  });
  it("makes one page per plan and one general page, with sources, a link to the app and no script", () => {
    const pages = answerPages();
    expect(pages.map((p) => p.path)).toEqual(["answers/zero-rupee-claim/", ...POLICIES.map((p) => `answers/${p.id}/`)]);
    for (const p of pages) {
      expect(p.html).not.toMatch(/<script|undefined|NaN|\[object/);
      expect(p.html).toContain('href="../../#my-own"');
      expect(sitemap()).toContain(p.path);
    }
    for (const p of pages.slice(1)) expect(p.html).toContain("<blockquote>");
  });
  it("never says SBI Pro starts again every year", () => {
    const pro = answerPages().find((p) => p.path.includes("pro"))!;
    expect(pro.html).toContain("sold for 2 or 3 years");
    expect(pro.html).not.toContain("starts again every policy year.</strong>");
  });
});
