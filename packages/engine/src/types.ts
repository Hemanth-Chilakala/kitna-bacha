/** Whole rupees. Always a non-negative safe integer. */
export type Rupees = number;
/** Calendar date, YYYY-MM-DD. No time zones. */
export type IsoDate = string;

/** Where a rule comes from in the insurer's document. */
export interface ClauseRef {
  sourceId: string;
  /** 1-based page in the PDF file, not the printed page number. */
  page: number;
  section: string;
  /** Short, verbatim. */
  quote: string;
}

export type RuleKey =
  | "coverLimit"
  | "coverReset"
  | "deductibleScope"
  | "deductibleReset"
  | "claimDate";

export interface SourceDoc {
  id: string;
  title: string;
  url: string;
  sha256: string;
  retrieved: IsoDate;
}

export interface AmountOptions {
  sumInsured: Rupees[];
  deductible: Rupees[];
  /** True when the insurer's document lists every amount sold. Otherwise these are only amounts it prints. */
  complete: boolean;
  /** Which amounts are sold together, when the document says so. */
  pairs?: { deductible: Rupees; sumInsured: Rupees[] }[];
}

export type CoverAdditionKind = "yearly_bonus" | "claim_free_bonus" | "recharge" | "optional_restore";

export interface CoverAddition {
  kind: CoverAdditionKind;
  /** One plain sentence for the customer. */
  summary: string;
  clauses: ClauseRef[];
}

export interface PolicyConfig {
  id: string;
  insurer: string;
  product: string;
  plan: string | null;
  uin: string;
  sources: SourceDoc[];
  /** Years in one policy period. */
  termYears: 1 | 2 | 3;
  coverReset: "policy_year";
  deductibleScope: "aggregate";
  deductibleReset: "policy_year" | "policy_term";
  options: AmountOptions;
  /** Features that can add cover beyond sumInsured. Results they could raise are marked, not recalculated. */
  coverAdditions: CoverAddition[];
  clauses: Record<RuleKey, ClauseRef[]>;
  /** Limits of what this configuration models, in plain words. */
  notes: string[];
}

export interface Stay {
  id: string;
  admission: IsoDate;
  /** Optional. A stay that crosses an anniversary cannot be placed with certainty. */
  discharge?: IsoDate;
  /** Amount the insurer accepts as eligible, before the deductible. */
  eligible: Rupees;
}

/** One ledger: one insured person, or one family sharing a floater. */
export interface Scenario {
  policyId: string;
  start: IsoDate;
  sumInsured: Rupees;
  deductible: Rupees;
  stays: Stay[];
}

/**
 * - below_deductible: the deductible took the whole bill
 * - paid: everything above the deductible was paid
 * - part_paid: cover ran out before everything above the deductible was paid
 * - cover_exhausted: something was due above the deductible but no cover was left
 */
export type StayStatus = "paid" | "part_paid" | "below_deductible" | "cover_exhausted" | "cannot_say";

export interface TraceStep {
  rule: RuleKey;
  /** Machine-readable step name, for example "deductible_applied". */
  step: string;
  amount: Rupees;
  clauses: ClauseRef[];
}

export interface StayResult {
  stayId: string;
  status: StayStatus;
  /** Set when status is "cannot_say". */
  reason: string | null;
  /** 0-based count of anniversaries since the start date. */
  policyYear: number | null;
  /** 0-based count of policy periods since the start date. */
  policyTerm: number | null;
  deductibleBefore: Rupees | null;
  deductibleUsed: Rupees | null;
  deductibleAfter: Rupees | null;
  coverBefore: Rupees | null;
  payout: Rupees | null;
  coverAfter: Rupees | null;
  /** eligible - payout: paid by the customer or another policy. */
  notPaid: Rupees | null;
  /** When not empty, cover limited this payout and these features could raise it: payout is the base calculation, additional cover may apply. */
  mayAdd: CoverAddition[];
  trace: TraceStep[];
}

export interface ScenarioResult {
  policyId: string;
  /** In admission order; ties keep input order. */
  stays: StayResult[];
  totalEligible: Rupees;
  totalPayout: Rupees | null;
}

export type Validation = { ok: true } | { ok: false; errors: string[] };
