/*
 * TEMPORARY FIXTURES, used only until data/policies/*.json is merged.
 * Quotes and page numbers were copied from the insurer PDFs, but the option lists
 * (cover and deductible amounts on offer) are placeholders and have not been checked.
 * Empty url means the document link is not yet confirmed. Delete this file at the merge.
 */
import type { ClauseRef, PolicyConfig } from "../types.ts";

const RETRIEVED = "2026-12-27";
const L = 100_000;

const HDFC_W = {
  id: "hdfc-wording", title: "my:health Medisure Super Top Up Insurance, policy wording",
  url: "https://www.hdfcergo.com/docs/default-source/downloads/policy-wordings/health/myhealth-medisure-super-top-up-insurance.pdf",
  sha256: "eb4984bd31cc9b855cbf6772cb8d0e2176f3dbec6604c5b5144df9367d419d6c", retrieved: RETRIEVED,
};
const SBI_W = {
  id: "sbi-wording", title: "SBIG Health Super Top-Up, policy wording",
  url: "", sha256: "075d04b6e1395ad03788a6b3bc491922be71503d752e976cfdac5b795ace29b6", retrieved: RETRIEVED,
};
const CARE_W = {
  id: "care-wording", title: "Supreme Enhance, policy terms and conditions",
  url: "https://cms.careinsurance.com/cms/public/uploads/download_center/supreme-enhance---policy-terms-and-conditions.pdf",
  sha256: "cac3d77cbd7fd3e518433844c14f905598f1b0e14d844875bf66fde406e0abab", retrieved: RETRIEVED,
};

const c = (sourceId: string, page: number, section: string, quote: string): ClauseRef => ({ sourceId, page, section, quote });

const hdfc: PolicyConfig = {
  id: "hdfc-medisure-super-top-up", insurer: "HDFC ERGO", product: "my:health Medisure Super Top Up", plan: null,
  uin: "HDFHLIP22021V042122", sources: [HDFC_W], termYears: 1,
  coverReset: "policy_year", deductibleScope: "aggregate", deductibleReset: "policy_year",
  options: { sumInsured: [3, 5, 7, 8, 10, 12, 15, 20].map((x) => x * L), deductible: [2, 3, 4, 5].map((x) => x * L) },
  clauses: {
    coverLimit: [c("hdfc-wording", 3, "Section A, Operative clause", "in excess of Aggregate Deductible and subject to a maximum of the Sum Insured as stated in the Schedule.")],
    coverReset: [c("hdfc-wording", 9, "Def 6, Sum Insured", "fresh limits up to the full Sum Insured as opted will be available for the second/third year.")],
    deductibleScope: [c("hdfc-wording", 9, "Def 3, Aggregate Deductible", "The deductible is applicable in aggregate towards hospitalization expenses incurred which are admissible under this Policy (and not excluded) during the Policy Year period")],
    deductibleReset: [c("hdfc-wording", 3, "Section A, Operative clause", "The liability of the Company to pay the admissible Claim under that Policy Year will commence only once Aggregate Deductible has been exhausted.")],
    claimDate: [c("hdfc-wording", 10, "Def 19, Policy Year", "Policy Year means a year following the Commencement Date and its subsequent annual anniversary.")],
  },
  notes: ["One person or one family floater, renewed every year on the same terms."],
};

const care: PolicyConfig = {
  id: "care-supreme-enhance-plan-a", insurer: "Care Health", product: "Supreme Enhance", plan: "Plan A",
  uin: "CHIHLIP25036V012425", sources: [CARE_W], termYears: 1,
  coverReset: "policy_year", deductibleScope: "aggregate", deductibleReset: "policy_year",
  options: { sumInsured: [5, 10, 15, 25, 50, 100].map((x) => x * L), deductible: [1, 2, 3, 5, 10].map((x) => x * L) },
  clauses: {
    coverLimit: [c("care-wording", 29, "6.1.7 (g), Payment Terms", "Under this Policy, the Company's total, cumulative, maximum liability during the Policy Year is maximum up to the Sum Insured")],
    coverReset: [c("care-wording", 29, "6.1.7 (g), Payment Terms", "maximum liability during the Policy Year is maximum up to the Sum Insured")],
    deductibleScope: [c("care-wording", 8, "Deductible", "Deductible will be applicable on the aggregate basis of all admissible claims in a Policy year under Plan A")],
    deductibleReset: [c("care-wording", 29, "Deductible (ii)", "The Deductible shall be applicable on an aggregate basis for all Claims made by the Insured Person in a Policy Year.")],
    claimDate: [c("care-wording", 29, "6.1.7 (f), Payment Terms", "The Claim shall be paid only for the Policy Year in which the Insured event which gives rise to a Claim under this Policy occurs.")],
  },
  notes: ["Plan A only: the deductible counts all claims in a year. Plan B applies it per claim and is not modelled."],
};

const sbiCommon = {
  insurer: "SBI General", product: "Health Super Top-Up", uin: "SBIHLIP25035V012425", sources: [SBI_W],
  coverReset: "policy_year" as const, deductibleScope: "aggregate" as const,
  options: { sumInsured: [5, 10, 15, 20].map((x) => x * L), deductible: [2, 3, 5].map((x) => x * L) },
};
const sbiCover = {
  coverLimit: [c("sbi-wording", 5, "3.1 In Patient Treatment", "in excess of Deductible amount and up to the Sum Insured as specified in the Policy Schedule.")],
  coverReset: [c("sbi-wording", 20, "Illustration: Application of Deductible, note 1", "The Sum Insured gets freshen every year.")],
  claimDate: [c("sbi-wording", 5, "18) Policy Year", "Policy Year means a period of 12 consecutive months starting from the Policy Period Start Date")],
};

const sbiPlus: PolicyConfig = {
  ...sbiCommon, id: "sbi-super-top-up-plus", plan: "Plus", termYears: 3, deductibleReset: "policy_year",
  clauses: {
    ...sbiCover,
    deductibleScope: [c("sbi-wording", 2, "15) Deductible", "the sum of all admissible claims under the Policy, subject to Policy terms and conditions, in a given Policy Year has to exceed the Aggregate Deductible")],
    deductibleReset: [c("sbi-wording", 20, "Illustration: Application of Deductible, note 2", "For Plan ‘Plus’, the Deductible reconstituted to every Policy Year (1 year)")],
  },
  notes: ["Shown with a 3-year policy period, as in the insurer's printed example."],
};

const sbiPro: PolicyConfig = {
  ...sbiCommon, id: "sbi-super-top-up-pro", plan: "Pro", termYears: 3, deductibleReset: "policy_term",
  clauses: {
    ...sbiCover,
    deductibleScope: [c("sbi-wording", 2, "15) Deductible", "the sum of all admissible claims under the Policy, subject to Policy terms and conditions, in a given Policy Period has to exceed the Aggregate Deductible")],
    deductibleReset: [c("sbi-wording", 20, "Illustration: Application of Deductible, note 2", "for Plan ‘Pro’ the Deductible gets reconstituted at the end of Policy Period (3 year)")],
  },
  notes: ["Shown with a 3-year policy period, as in the insurer's printed example."],
};

/** Contract order. The interface lists them alphabetically by insurer. */
export const POLICIES: PolicyConfig[] = [hdfc, care, sbiPlus, sbiPro];

/** Printed insurer examples the interface replays. Amounts as printed. */
export const PRINTED = {
  sbiPage20: {
    sourceId: "sbi-wording", page: 20, start: "2021-01-01", sumInsured: 5 * L, deductible: 2 * L,
    claims: [
      { admission: "2021-05-05", eligible: 1 * L },
      { admission: "2021-11-30", eligible: 3 * L },
      { admission: "2022-04-15", eligible: 2 * L },
      { admission: "2022-06-27", eligible: 3 * L },
    ],
    payouts: { "sbi-super-top-up-plus": [0, 2 * L, 0, 3 * L], "sbi-super-top-up-pro": [0, 2 * L, 2 * L, 3 * L] } as Record<string, number[]>,
    totals: { "sbi-super-top-up-plus": 5 * L, "sbi-super-top-up-pro": 7 * L } as Record<string, number>,
  },
  hdfcFaqPage3: { page: 3, sumInsured: 8 * L, deductible: 2 * L, claims: [1.5 * L, 3 * L, 5.5 * L], payouts: [0, 2.5 * L, 5.5 * L] },
};
