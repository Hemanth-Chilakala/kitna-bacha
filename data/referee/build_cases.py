"""Build data/referee/cases.json from the scenarios below.

Every case is computed with referee.py. Cases with a handCheck also carry
payouts (and some balances) worked out by hand from the policy wording; the
build stops if the model disagrees with any hand-checked number.
Run: python3 data/referee/build_cases.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import referee  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
POL = os.path.join(os.path.dirname(HERE), "policies")
H, C, SP, SR = ("hdfc-medisure-super-top-up", "care-supreme-enhance-plan-a",
                "sbi-super-top-up-plus", "sbi-super-top-up-pro")


def st(i, adm, amt, dis=None):
    s = {"id": i, "admission": adm, "eligible": amt}
    if dis:
        s["discharge"] = dis
    return s


def sc(pid, start, si, ded, stays):
    return {"policyId": pid, "start": start, "sumInsured": si, "deductible": ded, "stays": stays}


CASES = []


def case(cid, title, covers, scenario, hand=None):
    CASES.append({"id": cid, "title": title, "covers": covers, "scenario": scenario, "hand": hand})


# ---------------- HDFC: 8,00,000 cover, 2,00,000 deductible ----------------
case("hdfc-bill-equals-deductible", "One bill exactly equal to the deductible", ["deductible_boundary"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-06-10", 200000)]),
     {"arithmetic": ["used = min(2,00,000, 2,00,000) = 2,00,000",
                     "payout = min(2,00,000 - 2,00,000, 8,00,000) = 0",
                     "deductible left = 0, cover left = 8,00,000"],
      "payouts": {"s1": 0}, "deductibleAfter": {"s1": 0}, "coverAfter": {"s1": 800000}, "status": {"s1": "below_deductible"}})
case("hdfc-bill-deductible-minus-1", "One bill one rupee below the deductible", ["deductible_boundary"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-06-10", 199999)]),
     {"arithmetic": ["used = min(1,99,999, 2,00,000) = 1,99,999", "payout = 1,99,999 - 1,99,999 = 0", "deductible left = 2,00,000 - 1,99,999 = 1"],
      "payouts": {"s1": 0}, "deductibleAfter": {"s1": 1}, "status": {"s1": "below_deductible"}})
case("hdfc-bill-deductible-plus-1", "One bill one rupee above the deductible", ["deductible_boundary"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-06-10", 200001)]),
     {"arithmetic": ["used = min(2,00,001, 2,00,000) = 2,00,000", "payout = min(2,00,001 - 2,00,000, 8,00,000) = 1", "cover left = 8,00,000 - 1 = 7,99,999"],
      "payouts": {"s1": 1}, "coverAfter": {"s1": 799999}, "status": {"s1": "paid"}})
case("hdfc-last-rupee-of-deductible", "Second bill meets the last rupee of deductible", ["deductible_boundary"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-06-10", 199999), st("s2", "2025-07-01", 2)]),
     {"arithmetic": ["s1: used 1,99,999, deductible left 1, payout 0", "s2: used = min(2, 1) = 1, payout = min(2 - 1, 8,00,000) = 1"],
      "payouts": {"s1": 0, "s2": 1}, "deductibleAfter": {"s2": 0}, "status": {"s2": "paid"}})
case("hdfc-second-bill-alone", "The FAQ's Rs 3 lakh bill without the earlier Rs 1.5 lakh bill", ["same_final_bill"],
     sc(H, "2025-04-01", 800000, 200000, [st("s2", "2025-08-20", 300000)]),
     {"arithmetic": ["used = min(3,00,000, 2,00,000) = 2,00,000", "payout = min(1,00,000, 8,00,000) = 1,00,000",
                     "with the earlier 1,50,000 bill the same Rs 3 lakh pays 2,50,000 (examples/hdfc-faq-p3)"],
      "payouts": {"s2": 100000}})
case("hdfc-first-bill-last-day-of-year", "Earlier bill on the last day of year 0, next bill on the first day of year 1", ["policy_year_boundary", "same_final_bill"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2026-03-31", 150000), st("s2", "2026-04-01", 300000)]),
     {"arithmetic": ["year 1 starts on the first anniversary, 2026-04-01; 2026-03-31 is in year 0",
                     "s1: used 1,50,000, payout 0", "s2 (year 1, deductible back to 2,00,000): used 2,00,000, payout = 3,00,000 - 2,00,000 = 1,00,000"],
      "payouts": {"s1": 0, "s2": 100000}, "deductibleAfter": {"s1": 50000, "s2": 0}})
case("hdfc-both-bills-in-year-0", "First bill on the start date, second on the last day of year 0", ["policy_year_boundary", "same_final_bill"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-04-01", 150000), st("s2", "2026-03-31", 300000)]),
     {"arithmetic": ["both stays in year 0", "s1: used 1,50,000, left 50,000, payout 0", "s2: used 50,000, payout = 3,00,000 - 50,000 = 2,50,000"],
      "payouts": {"s1": 0, "s2": 250000}})
case("hdfc-cover-exhausted-exactly", "One bill uses exactly all cover; the next bill gets nothing", ["cover_exhausted_exactly"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-06-10", 1000000), st("s2", "2025-09-01", 50000)]),
     {"arithmetic": ["s1: used 2,00,000, payout = min(8,00,000, 8,00,000) = 8,00,000, cover left 0",
                     "s2: deductible left 0, excess 50,000, cover 0, payout 0, not paid 50,000"],
      "payouts": {"s1": 800000, "s2": 0}, "coverAfter": {"s1": 0, "s2": 0}, "status": {"s1": "paid", "s2": "cover_exhausted"}})
case("hdfc-cover-exhausted-partly", "Second bill is only partly paid because cover runs out", ["cover_exhausted_partly"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-06-10", 600000), st("s2", "2025-10-01", 600000)]),
     {"arithmetic": ["s1: used 2,00,000, payout 4,00,000, cover left 4,00,000",
                     "s2: used 0, payout = min(6,00,000, 4,00,000) = 4,00,000, not paid 2,00,000"],
      "payouts": {"s1": 400000, "s2": 400000}, "coverAfter": {"s2": 0}, "status": {"s2": "part_paid"}})
case("hdfc-cover-back-next-year", "Cover used up in year 0 is back in full in year 1", ["cover_exhausted_exactly", "policy_year_boundary"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2025-05-01", 1000000), st("s2", "2026-04-01", 1000000)]))
case("hdfc-largest-option", "Largest listed configuration, 20,00,000 cover with 5,00,000 deductible", ["cover_exhausted_exactly"],
     sc(H, "2025-04-01", 2000000, 500000, [st("s1", "2025-06-10", 2500000), st("s2", "2025-06-11", 1)]))
case("hdfc-stay-crosses-anniversary", "A stay crossing the anniversary blocks later stays that depend on it", ["anniversary_crossing"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2026-03-28", 300000, "2026-04-03"), st("s2", "2026-06-01", 300000),
                                          st("s3", "2027-05-01", 300000)]),
     {"arithmetic": ["s1 admitted in year 0, discharged in year 1: cannot say",
                     "s2 is in year 1, whose balances depend on where s1 falls: cannot say",
                     "s3 is in year 2, both balances fresh: payout = 3,00,000 - 2,00,000 = 1,00,000; total payout unknown"],
      "payouts": {"s1": None, "s2": None, "s3": 100000}, "status": {"s1": "cannot_say", "s2": "cannot_say", "s3": "paid"}})
case("hdfc-discharge-on-anniversary", "Discharge on the anniversary itself counts as crossing", ["anniversary_crossing", "policy_year_boundary"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2026-03-31", 300000, "2026-04-01")]))
case("hdfc-discharge-day-before-anniversary", "Discharge on the last day of the year does not cross", ["policy_year_boundary"],
     sc(H, "2025-04-01", 800000, 200000, [st("s1", "2026-03-25", 300000, "2026-03-31")]))
case("hdfc-no-stays", "No hospital stays", ["zero_stays"], sc(H, "2025-04-01", 800000, 200000, []))
case("hdfc-input-out-of-order", "Stays given out of admission order are processed by admission date", ["ordering"],
     sc(H, "2025-04-01", 800000, 200000, [st("late", "2025-09-01", 300000), st("early", "2025-05-01", 150000)]))
case("hdfc-same-day-ties", "Two stays on the same day keep input order", ["ordering"],
     sc(H, "2025-04-01", 800000, 200000, [st("b", "2025-07-01", 300000), st("a", "2025-07-01", 150000)]),
     {"arithmetic": ["b first: used 2,00,000, payout 1,00,000", "a second: deductible left 0, payout 1,50,000", "total 2,50,000, same as the reverse order"],
      "payouts": {"b": 100000, "a": 150000}})

# ---------------- SBI: 5,00,000 cover, 2,00,000 deductible, 3-year period ----------------
case("sbi-plus-leap-day-start", "29 February start: 28 February 2025 begins year 1 (Plus)", ["leap_day_start", "policy_year_boundary"],
     sc(SP, "2024-02-29", 500000, 200000, [st("s1", "2025-02-27", 150000), st("s2", "2025-02-28", 300000)]),
     {"arithmetic": ["first anniversary of 2024-02-29 is 2025-02-28 (contract rule 1)", "s1 year 0: used 1,50,000, payout 0",
                     "s2 year 1, Plus deductible back to 2,00,000: payout = 3,00,000 - 2,00,000 = 1,00,000"],
      "payouts": {"s1": 0, "s2": 100000}, "deductibleAfter": {"s2": 0}})
case("sbi-pro-leap-day-start", "Same stays under Pro: deductible carries into year 1", ["leap_day_start", "sbi_pro_years"],
     sc(SR, "2024-02-29", 500000, 200000, [st("s1", "2025-02-27", 150000), st("s2", "2025-02-28", 300000)]),
     {"arithmetic": ["s1 year 0 term 0: used 1,50,000, left 50,000", "s2 year 1 term 0: used 50,000, payout = 3,00,000 - 50,000 = 2,50,000"],
      "payouts": {"s1": 0, "s2": 250000}})
case("sbi-pro-leap-year-anniversary", "29 February start: 2028-02-29 is a real anniversary and starts term 1", ["leap_day_start", "sbi_new_term"],
     sc(SR, "2024-02-29", 500000, 200000, [st("s1", "2028-02-28", 100000), st("s2", "2028-02-29", 250000)]),
     {"arithmetic": ["2028-02-28 is year 3 (term 1, since 3 // 3 = 1); 2028-02-29 is year 4 (term 1)",
                     "s1: used 1,00,000, left 1,00,000", "s2: used 1,00,000, payout 1,50,000"],
      "payouts": {"s1": 0, "s2": 150000}})
case("sbi-pro-years-1-to-3-and-new-term", "Pro across years 0, 1, 2 and into a new policy period", ["sbi_pro_years", "sbi_new_term"],
     sc(SR, "2025-01-01", 500000, 200000, [st("y0", "2025-03-01", 50000), st("y1", "2026-02-01", 100000), st("y2", "2027-06-01", 100000),
                                           st("y3a", "2028-01-01", 100000), st("y3b", "2028-03-01", 250000)]),
     {"arithmetic": ["term 0 deductible 2,00,000: y0 uses 50,000 (left 1,50,000); y1 uses 1,00,000 (left 50,000)",
                     "y2 uses 50,000, payout 50,000, year 2 cover 4,50,000 left",
                     "2028-01-01 is year 3 = term 1: deductible back to 2,00,000; y3a uses 1,00,000, payout 0",
                     "y3b uses 1,00,000, payout 1,50,000"],
      "payouts": {"y0": 0, "y1": 0, "y2": 50000, "y3a": 0, "y3b": 150000}, "deductibleAfter": {"y1": 50000, "y3a": 100000}})
case("sbi-plus-same-stays-as-pro-years", "The same five stays under Plus", ["sbi_pro_years", "same_final_bill"],
     sc(SP, "2025-01-01", 500000, 200000, [st("y0", "2025-03-01", 50000), st("y1", "2026-02-01", 100000), st("y2", "2027-06-01", 100000),
                                           st("y3a", "2028-01-01", 100000), st("y3b", "2028-03-01", 250000)]),
     {"arithmetic": ["each year starts with 2,00,000 deductible; y0, y1, y2 and y3a are all below it, payout 0",
                     "y3b: deductible left 1,00,000, payout 2,50,000 - 1,00,000 = 1,50,000", "Pro paid 50,000 more on the same history (y2)"],
      "payouts": {"y0": 0, "y1": 0, "y2": 0, "y3a": 0, "y3b": 150000}})
case("sbi-pro-cover-resets-deductible-does-not", "Pro: cover returns in year 1, deductible does not", ["cover_exhausted_exactly", "cover_exhausted_partly", "sbi_pro_years"],
     sc(SR, "2025-01-01", 500000, 200000, [st("s1", "2025-04-01", 700000), st("s2", "2025-08-01", 100000), st("s3", "2026-03-01", 600000)]),
     {"arithmetic": ["s1: used 2,00,000, payout 5,00,000, year 0 cover 0", "s2: cover 0, payout 0",
                     "s3 year 1: deductible still 0 in term 0, cover back to 5,00,000, payout = min(6,00,000, 5,00,000) = 5,00,000, not paid 1,00,000"],
      "payouts": {"s1": 500000, "s2": 0, "s3": 500000}, "status": {"s1": "paid", "s2": "cover_exhausted", "s3": "part_paid"}})
case("sbi-pro-claim-free-year-0", "Pro: nothing in year 0, a large bill in year 1 (cumulative bonus would change it)", ["sbi_pro_years", "cover_exhausted_partly"],
     sc(SR, "2025-01-01", 500000, 200000, [st("s1", "2026-07-01", 800000)]),
     {"arithmetic": ["used 2,00,000, excess 6,00,000, payout = min(6,00,000, 5,00,000) = 5,00,000",
                     "under 3.25 a claim-free year 0 would add 50,000 bonus; the real payout could be 5,50,000"],
      "payouts": {"s1": 500000}})
case("sbi-pro-stay-crosses-term-boundary", "Pro: a stay crossing into a new policy period blocks the whole new period", ["anniversary_crossing", "sbi_new_term"],
     sc(SR, "2025-01-01", 500000, 200000, [st("s1", "2027-12-28", 300000, "2028-01-04"), st("s2", "2028-05-01", 100000),
                                           st("s3", "2029-05-01", 300000), st("s4", "2031-02-01", 300000)]),
     {"arithmetic": ["s1: year 2 (term 0) to year 3 (term 1): cannot say",
                     "s2 (year 3) and s3 (year 4) share term 1's deductible, which s1 may have used: cannot say",
                     "s4: 2031-02-01 is year 6 = term 2, fresh deductible: payout = 3,00,000 - 2,00,000 = 1,00,000"],
      "payouts": {"s1": None, "s2": None, "s3": None, "s4": 100000}})
case("sbi-plus-stay-crosses-anniversary", "The same stays under Plus: only year 3 is blocked", ["anniversary_crossing"],
     sc(SP, "2025-01-01", 500000, 200000, [st("s1", "2027-12-28", 300000, "2028-01-04"), st("s2", "2028-05-01", 100000),
                                           st("s3", "2029-05-01", 300000), st("s4", "2031-02-01", 300000)]))
case("sbi-plus-printed-without-claim-1", "SBI illustration without its first claim (Plus)", ["same_final_bill"],
     sc(SP, "2021-01-01", 500000, 200000, [st("claim-2", "2021-11-30", 300000), st("claim-3", "2022-04-15", 200000), st("claim-4", "2022-06-27", 300000)]),
     {"arithmetic": ["claim-2: used 2,00,000, payout 1,00,000 (2,00,000 with claim-1 present)", "claim-3 year 1: used 2,00,000, payout 0", "claim-4: payout 3,00,000; total 4,00,000"],
      "payouts": {"claim-2": 100000, "claim-3": 0, "claim-4": 300000}})
case("sbi-pro-printed-without-claim-1", "SBI illustration without its first claim (Pro)", ["same_final_bill", "sbi_pro_years"],
     sc(SR, "2021-01-01", 500000, 200000, [st("claim-2", "2021-11-30", 300000), st("claim-3", "2022-04-15", 200000), st("claim-4", "2022-06-27", 300000)]))
case("sbi-pro-no-stays", "Pro with no stays", ["zero_stays"], sc(SR, "2025-01-01", 500000, 200000, []))

# ---------------- Care Plan A ----------------
for suffix, hist, title in [("a", [], "no earlier bill"),
                            ("b", [st("h1", "2025-06-01", 150000)], "earlier 1,50,000 bill in the same year"),
                            ("c", [st("h1", "2025-03-15", 150000)], "earlier 1,50,000 bill in the previous year"),
                            ("d", [st("h1", "2025-06-01", 1100000)], "earlier 11,00,000 bill in the same year")]:
    hand = None
    if suffix == "b":
        hand = {"arithmetic": ["h1: used 1,50,000, left 50,000", "final: used 50,000, payout 4,50,000 (3,00,000 with no history)"],
                "payouts": {"h1": 0, "final": 450000}}
    if suffix == "d":
        hand = {"arithmetic": ["h1: used 2,00,000, payout 9,00,000, cover left 1,00,000", "final: payout = min(5,00,000, 1,00,000) = 1,00,000, part paid"],
                "payouts": {"h1": 900000, "final": 100000}, "status": {"final": "part_paid"}}
    case("care-same-final-bill-%s" % suffix, "Same 5,00,000 final bill, %s" % title, ["same_final_bill"],
         sc(C, "2024-04-01" if suffix == "c" else "2025-04-01", 1000000, 200000,
            hist + [st("final", "2025-09-01", 500000)]), hand)
case("care-exhausted-then-another-bill", "Cover exhausted; next bill gets nothing in the model (recharge would change it)", ["cover_exhausted_exactly"],
     sc(C, "2025-04-01", 2500000, 1000000, [st("s1", "2025-06-01", 3500000), st("s2", "2025-07-01", 200000)]),
     {"arithmetic": ["s1: used 10,00,000, payout 25,00,000, cover 0", "s2: cover 0, payout 0 in the model; 3.1.4 recharge could pay 2,00,000"],
      "payouts": {"s1": 2500000, "s2": 0}, "status": {"s2": "cover_exhausted"}})
case("care-new-year-after-exhaustion", "Year 1 bill after year 0 exhaustion (bonus would change it)", ["cover_exhausted_partly", "policy_year_boundary"],
     sc(C, "2025-04-01", 2500000, 1000000, [st("s1", "2025-06-01", 3500000), st("s2", "2026-04-01", 4000000)]))


def build():
    pols = {p: json.load(open(os.path.join(POL, p + ".json"))) for p in (H, C, SP, SR)}
    out = []
    for c in CASES:
        res = referee.simulate(pols[c["scenario"]["policyId"]], c["scenario"])
        by = {r["stayId"]: r for r in res["stays"]}
        h = c["hand"]
        if h:
            for field, key in (("payouts", "payout"), ("deductibleAfter", "deductibleAfter"),
                               ("coverAfter", "coverAfter"), ("status", "status")):
                for sid, v in h.get(field, {}).items():
                    if by[sid][key] != v:
                        raise SystemExit("hand check failed: %s %s %s: hand %r, model %r" % (c["id"], sid, key, v, by[sid][key]))
        caveats = {r["stayId"]: r.pop("sensitiveTo") for r in res["stays"]}
        item = {"id": c["id"], "title": c["title"], "covers": c["covers"], "scenario": c["scenario"], "expected": res,
                "caveats": {k: v for k, v in caveats.items() if v}}
        if h:
            item["handCheck"] = {"arithmetic": h["arithmetic"],
                                 "checked": {k: h[k] for k in ("payouts", "deductibleAfter", "coverAfter", "status") if k in h}}
        out.append(item)
    meta = {
        "about": "Expected results from data/referee/referee.py, written from docs/CONTRACT.md and the policy wordings, independently of packages/engine.",
        "compare": ["Compare every StayResult field except trace and reason, plus totalEligible and totalPayout.",
                    "For a stay that itself crosses an anniversary, policyYear and policyTerm are null.",
                    "For a later stay that is cannot_say only because it depends on such a stay, policyYear and policyTerm are its own (known) values; all money fields are null."],
        "statusRules": {"below_deductible": "eligible <= deductibleBefore, so nothing is left after the deductible",
                        "cover_exhausted": "something is left after the deductible but coverBefore is 0",
                        "part_paid": "0 < payout < eligible - deductibleUsed",
                        "paid": "payout == eligible - deductibleUsed > 0"},
        "dependencyRule": "A later stay is cannot_say if its policy year is between the admission and discharge policy years of a crossing stay, or its deductible period (year, or term for policy_term resets) is between theirs.",
        "caveats": "Per stay, features of the real policy that could change the number (not modelled). Keys are explained in data/CHALLENGES.md.",
        "dates": "Stays without a discharge date are assumed to end in the policy year of admission."}
    with open(os.path.join(HERE, "cases.json"), "w") as f:
        json.dump({"meta": meta, "cases": out}, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print("wrote %d cases, %d hand-checked" % (len(out), sum(1 for c in out if "handCheck" in c)))


if __name__ == "__main__":
    build()
