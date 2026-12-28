"""Independent reference model for KitnaBacha expected results.

Written from docs/CONTRACT.md (rules 1-7) and the policy wordings, without
reference to packages/engine. Standard library only. Whole rupees only.

Conventions this model uses where the contract is silent (see cases.json "meta"):
- Status: below_deductible when nothing is left after the deductible
  (eligible <= deductibleBefore); cover_exhausted when something is left but
  coverBefore is 0; part_paid when 0 < payout < eligible - deductibleUsed;
  otherwise paid.
- A stay that crosses an anniversary is cannot_say with policyYear/Term null.
  A later stay is cannot_say when its policy year lies in the span of years the
  crossing stay could belong to, or its deductible period does. Such a
  dependent stay keeps its own policyYear and policyTerm; money fields are null.
- totalPayout is null when any stay is cannot_say.
"""
from datetime import date

RESETS = ("policy_year", "policy_term")


def d(s):
    return date.fromisoformat(s)


def anniversary(start, k):
    """Date on which policy year k begins (rule 1)."""
    y = start.year + k
    try:
        return date(y, start.month, start.day)
    except ValueError:  # 29 February start in a common year
        return date(y, 2, 28)


def policy_year(start, day):
    if day < start:
        raise ValueError("date %s is before start %s" % (day, start))
    n = day.year - start.year
    while n > 0 and anniversary(start, n) > day:
        n -= 1
    return n


def validate(policy, scenario):
    errs = []
    def is_rupees(v):
        return isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 2**53 - 1
    try:
        start = d(scenario["start"])
    except Exception:
        return ["bad start date"]
    for k in ("sumInsured", "deductible"):
        if not is_rupees(scenario.get(k)):
            errs.append("%s must be whole rupees" % k)
    if scenario.get("policyId") != policy["id"]:
        errs.append("policyId mismatch")
    seen = set()
    for s in scenario.get("stays", []):
        if s["id"] in seen:
            errs.append("duplicate stay id %s" % s["id"])
        seen.add(s["id"])
        if not is_rupees(s.get("eligible")):
            errs.append("stay %s: eligible must be whole rupees" % s["id"])
        try:
            a = d(s["admission"])
        except Exception:
            errs.append("stay %s: bad admission" % s["id"]); continue
        if a < start:
            errs.append("stay %s: admission before start" % s["id"])
        if s.get("discharge") is not None:
            try:
                b = d(s["discharge"])
            except Exception:
                errs.append("stay %s: bad discharge" % s["id"]); continue
            if b < a:
                errs.append("stay %s: discharge before admission" % s["id"])
    return errs


def sensitivity(policy_id, res, paid_years):
    """Features of the real policy that could change this stay's numbers."""
    out = []
    if res["status"] == "cannot_say":
        return out
    excess = res["_excess"]
    binds = res["payout"] < excess  # cover limited this stay
    n = res["policyYear"]
    if policy_id.startswith("sbi-"):
        if binds and any(y not in paid_years for y in range(n)):
            out.append("sbi_cumulative_bonus")      # +10% after a claim-free year, base cover
        if res["_after_settlement"] and binds:
            out.append("sbi_unlimited_restore_optional")
    if policy_id.startswith("care-"):
        if binds and n >= 1:
            out.append("care_cumulative_bonus")     # +10% per completed year, base cover
        if binds:
            out.append("care_unlimited_automatic_recharge")
    # Policy-wide features (HDFC co-payment above age 80, waiting periods,
    # floater sharing) are listed in data/CHALLENGES.md, not per stay.
    return out


def simulate(policy, scenario):
    errs = validate(policy, scenario)
    if errs:
        raise ValueError("; ".join(errs))
    assert policy["deductibleReset"] in RESETS
    ty = policy["termYears"]
    by_term = policy["deductibleReset"] == "policy_term"
    start = d(scenario["start"])
    si, ded = scenario["sumInsured"], scenario["deductible"]
    stays = scenario.get("stays", [])
    order = sorted(range(len(stays)), key=lambda i: (stays[i]["admission"], i))
    dper = (lambda n: n // ty) if by_term else (lambda n: n)

    cover, dleft, settled = {}, {}, {}
    unknown_years, unknown_dp = {}, {}
    out = []
    for i in order:
        s = stays[i]
        n = policy_year(start, d(s["admission"]))
        t, dp = n // ty, dper(n)
        r = {"stayId": s["id"], "status": None, "reason": None,
             "policyYear": n, "policyTerm": t,
             "deductibleBefore": None, "deductibleUsed": None, "deductibleAfter": None,
             "coverBefore": None, "payout": None, "coverAfter": None, "notPaid": None}
        n2 = policy_year(start, d(s["discharge"])) if s.get("discharge") else n
        if n2 > n:
            r.update(status="cannot_say", policyYear=None, policyTerm=None,
                     reason="stay %s is admitted in policy year %d and discharged in policy year %d" % (s["id"], n, n2))
            for y in range(n, n2 + 1):
                unknown_years.setdefault(y, s["id"])
                unknown_dp.setdefault(dper(y), s["id"])
            out.append(r); continue
        if n in unknown_years or dp in unknown_dp:
            src = unknown_years.get(n) or unknown_dp.get(dp)
            r.update(status="cannot_say",
                     reason="balances depend on stay %s, which crosses an anniversary" % src)
            out.append(r); continue
        cb = cover.setdefault(n, si)
        db = dleft.setdefault(dp, ded)
        e = s["eligible"]
        used = min(e, db)
        excess = e - used
        pay = min(excess, cb)
        if excess == 0:
            st = "below_deductible"
        elif cb == 0:
            st = "cover_exhausted"
        elif pay < excess:
            st = "part_paid"
        else:
            st = "paid"
        r.update(status=st, deductibleBefore=db, deductibleUsed=used, deductibleAfter=db - used,
                 coverBefore=cb, payout=pay, coverAfter=cb - pay, notPaid=e - pay)
        r["_excess"] = excess
        r["_after_settlement"] = settled.get(n, False)
        if pay > 0:
            settled[n] = True
        cover[n] = cb - pay
        dleft[dp] = db - used
        out.append(r)
    paid_years = {r["policyYear"] for r in out if r["status"] != "cannot_say" and r["payout"] > 0}
    for r in out:
        r["sensitiveTo"] = sensitivity(policy["id"], r, paid_years)
        r.pop("_excess", None); r.pop("_after_settlement", None)
    total_e = sum(s["eligible"] for s in stays)
    total_p = None if any(r["status"] == "cannot_say" for r in out) else sum(r["payout"] for r in out)
    return {"policyId": scenario["policyId"], "stays": out,
            "totalEligible": total_e, "totalPayout": total_p}
