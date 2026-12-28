import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../packages/knowledge/src/text.ts";
import { amounts, checkFile, policiesFor } from "../inputs/leak.ts";

const manifest = JSON.parse(readFileSync(new URL("../inputs/manifest.json", import.meta.url), "utf8"));
const haveSources = existsSync(join(process.env.HOME ?? "", "irys/sources/sbi-super-top-up.pdf"));

describe("leak check", () => {
  it("reads Indian and plain amounts, lakhs, and skips dates", () => {
    expect(amounts("Rs. 12,50,000 and 750,000 then 550000, Rs 2 lakhs, 8 lacs, on 05-05-2021 for 500").map((a) => a.value)).toEqual([
      1250000, 750000, 550000, 200000, 800000,
    ]);
  });

  it("flags two printed amounts near each other, and not when far apart", () => {
    const near = "=== sbi-super-top-up page 20 ===\nClaim 1 1,00,000 then 3,00,000";
    const far = `=== sbi-super-top-up page 20 ===\nClaim 1 1,00,000 ${"x".repeat(500)} 3,00,000`;
    const ids = policiesFor(["sbi-super-top-up"]);
    expect(checkFile("t", near, ids).leaks.map((l) => l.example)).toEqual(["sbi-p20-plus", "sbi-p20-pro"]);
    expect(checkFile("t", far, ids).leaks).toEqual([]);
  });

  it("flags an example whose quote survives even with no telling amounts", () => {
    const text = "=== hdfc-faq page 1 ===\nthe first Rs 2 lakhs of a claim amount will be paid by your existing policy and the rest of the claim upto Rs 8 lacs will be paid";
    expect(checkFile("t", text, policiesFor(["hdfc-faq"])).leaks.map((l) => l.example)).toEqual(["hdfc-faq-p1"]);
  });
});

describe.skipIf(!haveSources)("generated inputs (needs ~/irys/sources)", () => {
  it("are rebuilt byte for byte as in the manifest", async () => {
    const { build } = await import("../inputs/generate.ts");
    const { files } = build(true);
    for (const [file, text] of Object.entries(files)) expect(sha256(text), file).toBe(manifest.files[file].sha256);
  });

  it("without the cuts, every printed example is caught", async () => {
    const { build } = await import("../inputs/generate.ts");
    const { files, manifest: m } = build(false);
    const caught = new Set<string>();
    for (const [file, text] of Object.entries(files)) {
      for (const l of checkFile(file, text, policiesFor(m.files[file]!.sources)).leaks) caught.add(l.example);
    }
    expect([...caught].sort()).toEqual(["care-p29-case-1", "care-p29-case-2", "care-p29-case-3", "hdfc-faq-p1", "hdfc-faq-p3", "sbi-p20-plus", "sbi-p20-pro"]);
  });
});
