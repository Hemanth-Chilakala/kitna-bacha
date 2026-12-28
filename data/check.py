#!/usr/bin/env python3
"""Check data/ against the shared contract and, when available, the insurer PDFs.

Usage:
    python3 data/check.py [SOURCES_DIR]

SOURCES_DIR holds <sourceId>.pdf for every source (PDFs are not in the repo).
Without it, or when it is missing, hash and quote checks are reported as SKIP.
Quotes are compared with the text of the stated PDF page, taken from
`pdftotext` (poppler) when it is on PATH, otherwise from <sourceId>.txt in
SOURCES_DIR with pages separated by form feeds. Matching ignores case,
whitespace, typographic quotes and dashes, and treats the ligatures fi, fl, ff,
ffi, ffl and an unmapped glyph (U+FFFD) as the same character.

Standard library only. Exit status is 1 if any check fails.
"""
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
RULE_KEYS = ["coverLimit", "coverReset", "deductibleScope", "deductibleReset", "claimDate"]
STATUSES = {"paid", "part_paid", "below_deductible", "cover_exhausted", "cannot_say"}
MONEY = ["deductibleBefore", "deductibleUsed", "deductibleAfter", "coverBefore", "payout", "coverAfter", "notPaid"]
FALLBACK_IDS = ["hdfc-medisure-super-top-up", "care-supreme-enhance-plan-a",
                "sbi-super-top-up-plus", "sbi-super-top-up-pro"]

counts = {"PASS": 0, "FAIL": 0, "WARN": 0, "SKIP": 0}


def report(kind, msg):
    counts[kind] += 1
    if kind != "PASS" or os.environ.get("VERBOSE"):
        print("%s %s" % (kind, msg))


def check(cond, msg):
    report("PASS" if cond else "FAIL", msg)
    return cond


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def contract_ids():
    try:
        text = open(os.path.join(ROOT, "docs", "CONTRACT.md"), encoding="utf-8").read()
        sec = text.split("## Policy ids", 1)[1].split("##", 1)[0]
        ids = re.findall(r"`([a-z0-9-]+)`", sec)
        return ids or FALLBACK_IDS
    except (OSError, IndexError):
        return FALLBACK_IDS


def is_date(s):
    try:
        return isinstance(s, str) and len(s) == 10 and date.fromisoformat(s) is not None
    except ValueError:
        return False


def is_rupees(v):
    return isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 2 ** 53 - 1


# ---------- text normalisation for quote matching ----------
_PUNCT = {"\u2018": "'", "\u2019": "'", "\u201b": "'", "\u2032": "'", "\u201c": '"', "\u201d": '"',
          "\u2013": "-", "\u2014": "-", "\u2010": "-", "\u2011": "-", "\u2212": "-", "\u00a0": " "}


def norm(s):
    s = unicodedata.normalize("NFKC", s).replace("\u00ad", "")
    for a, b in _PUNCT.items():
        s = s.replace(a, b)
    s = s.casefold()
    s = re.sub(r"ff[il]|f[fil]|\ufffd", "\x01", s)
    return re.sub(r"\s+", " ", s).strip()


class Pages:
    def __init__(self, folder):
        self.folder = folder
        self.tool = shutil.which("pdftotext")
        self.cache = {}

    def texts(self, source_id, page):
        key = (source_id, page)
        if key in self.cache:
            return self.cache[key]
        out = []
        pdf = os.path.join(self.folder, source_id + ".pdf")
        if self.tool and os.path.exists(pdf):
            for mode in ([], ["-raw"], ["-layout"]):
                r = subprocess.run([self.tool, "-q", "-f", str(page), "-l", str(page)] + mode + [pdf, "-"],
                                   capture_output=True, text=True, encoding="utf-8", errors="replace")
                if r.returncode == 0:
                    out.append(r.stdout)
        else:
            txt = os.path.join(self.folder, source_id + ".txt")
            if os.path.exists(txt):
                pages = open(txt, encoding="utf-8", errors="replace").read().split("\f")
                if 0 < page <= len(pages):
                    out.append(pages[page - 1])
        self.cache[key] = out
        return out


def quote_found(pages, source_id, page, quote):
    texts = pages.texts(source_id, page)
    if not texts:
        return None
    q = norm(quote)
    q2 = q.replace(" ", "")
    for t in texts:
        n = norm(t)
        if q in n or q2 in n.replace(" ", ""):
            return True
    return False


# ---------- shape checks ----------
def check_clause(where, c, source_ids):
    ok = isinstance(c, dict) and set(c) == {"sourceId", "page", "section", "quote"}
    ok = ok and c["sourceId"] in source_ids and isinstance(c["page"], int) and c["page"] >= 1
    ok = ok and isinstance(c["section"], str) and c["section"].strip() != ""
    ok = ok and isinstance(c["quote"], str) and 0 < len(c["quote"].split()) < 40
    return check(ok, "%s: clause shape (sourceId known, page >= 1, section, quote under 40 words)" % where)


def check_policy(path, ids):
    p = load(path)
    name = os.path.basename(path)[:-5]
    w = "policies/%s" % name
    keys = {"id", "insurer", "product", "plan", "uin", "sources", "termYears", "coverReset",
            "deductibleScope", "deductibleReset", "options", "coverAdditions", "clauses", "notes"}
    check(isinstance(p, dict) and set(p) == keys, "%s: has exactly the PolicyConfig keys" % w)
    check(p.get("id") == name and name in ids, "%s: id matches file name and contract ids" % w)
    for k in ("insurer", "product", "uin"):
        check(isinstance(p.get(k), str) and p[k].strip() != "", "%s: %s is a non-empty string" % (w, k))
    check(p.get("plan") is None or (isinstance(p["plan"], str) and p["plan"] != ""), "%s: plan is string or null" % w)
    check(p.get("termYears") in (1, 2, 3), "%s: termYears in 1|2|3" % w)
    check(p.get("coverReset") == "policy_year", "%s: coverReset is policy_year" % w)
    check(p.get("deductibleScope") == "aggregate", "%s: deductibleScope is aggregate" % w)
    check(p.get("deductibleReset") in ("policy_year", "policy_term"), "%s: deductibleReset valid" % w)
    o = p.get("options", {})
    amounts = lambda v: isinstance(v, list) and v and all(is_rupees(x) and x > 0 for x in v) and v == sorted(set(v))
    check(isinstance(o, dict) and set(o) - {"pairs"} == {"sumInsured", "deductible", "complete"}
          and amounts(o["sumInsured"]) and amounts(o["deductible"]) and isinstance(o["complete"], bool),
          "%s: options are sorted, unique, positive whole rupees" % w)
    if "pairs" in o:
        check([x["deductible"] for x in o["pairs"]] == o["deductible"]
              and all(amounts(x["sumInsured"]) for x in o["pairs"])
              and sorted({v for x in o["pairs"] for v in x["sumInsured"]}) == o["sumInsured"],
              "%s: pairs use exactly the listed amounts" % w)
    srcs = p.get("sources", [])
    sids = set()
    for s in srcs:
        ok = isinstance(s, dict) and set(s) == {"id", "title", "url", "sha256", "retrieved"}
        ok = ok and re.fullmatch(r"[0-9a-f]{64}", s.get("sha256", "")) is not None and is_date(s.get("retrieved"))
        check(ok, "%s: source %s shape" % (w, s.get("id")))
        if not s.get("url"):
            report("WARN", "%s: source %s has no url" % (w, s.get("id")))
        sids.add(s.get("id"))
    cl = p.get("clauses", {})
    check(isinstance(cl, dict) and set(cl) == set(RULE_KEYS), "%s: clauses has every RuleKey" % w)
    notes = p.get("notes", [])
    check(isinstance(notes, list) and all(isinstance(n, str) and n for n in notes), "%s: notes are strings" % w)
    for k in RULE_KEYS:
        refs = cl.get(k, [])
        if not refs:
            check(any(n.startswith(k + ":") for n in notes),
                  "%s: %s has no clause, so a note starting '%s:' explains why" % (w, k, k))
        for i, c in enumerate(refs):
            check_clause("%s %s[%d]" % (w, k, i), c, sids)
    return p


def check_example_file(path, policies, referee):
    ex = load(path)
    name = os.path.basename(path)[:-5]
    w = "examples/%s" % name
    check(ex.get("policyId") == name and name in policies, "%s: policyId matches file and a policy" % w)
    pol = policies.get(name)
    sids = {s["id"] for s in pol["sources"]} if pol else set()
    items = ex.get("examples", [])
    check(isinstance(items, list) and items, "%s: has examples" % w)
    for e in items:
        ew = "%s#%s" % (w, e.get("id"))
        need = {"id", "sourceId", "page", "section", "quote", "printedInputs", "printedOutputs",
                "scenario", "expectedPayouts", "inferred"}
        check(need <= set(e), "%s: has required keys" % ew)
        check(e.get("sourceId") in sids and isinstance(e.get("page"), int), "%s: source and page" % ew)
        check(isinstance(e.get("inferred"), list), "%s: inferred is a list" % ew)
        if pol and referee:
            try:
                res = referee.simulate(pol, e["scenario"])
                got = {r["stayId"]: r["payout"] for r in res["stays"]}
                check(got == e["expectedPayouts"],
                      "%s: contract model reproduces the printed payouts %s" % (ew, e["expectedPayouts"]))
                if "expectedTotal" in e:
                    check(res["totalPayout"] == e["expectedTotal"], "%s: printed total %s" % (ew, e["expectedTotal"]))
            except Exception as err:  # noqa: BLE001
                check(False, "%s: replay failed: %s" % (ew, err))
    return ex


def check_cases(policies, referee):
    path = os.path.join(DATA, "referee", "cases.json")
    if not os.path.exists(path):
        check(False, "referee/cases.json exists")
        return
    doc = load(path)
    cases = doc.get("cases", [])
    check(len(cases) >= 24, "referee: at least 24 cases (%d)" % len(cases))
    check(len({c["id"] for c in cases}) == len(cases), "referee: case ids unique")
    checked = sum(1 for c in cases if c.get("handCheck"))
    check(checked >= 8, "referee: at least 8 hand-checked cases (%d)" % checked)
    for c in cases:
        w = "referee#%s" % c["id"]
        sc, exp = c["scenario"], c["expected"]
        pol = policies.get(sc.get("policyId"))
        if not check(pol is not None, "%s: policy exists" % w):
            continue
        for r in exp["stays"]:
            ok = r["status"] in STATUSES
            if r["status"] == "cannot_say":
                ok = ok and all(r[k] is None for k in MONEY)
            else:
                ok = ok and all(is_rupees(r[k]) for k in MONEY)
                ok = ok and r["deductibleAfter"] == r["deductibleBefore"] - r["deductibleUsed"]
                ok = ok and r["coverAfter"] == r["coverBefore"] - r["payout"]
            check(ok, "%s/%s: expected stay is internally consistent" % (w, r["stayId"]))
        if referee:
            got = referee.simulate(pol, sc)
            strip = lambda res: [{k: v for k, v in r.items() if k not in ("reason", "sensitiveTo")} for r in res["stays"]]
            check(strip(got) == strip(exp) and got["totalPayout"] == exp["totalPayout"]
                  and got["totalEligible"] == exp["totalEligible"],
                  "%s: stored expected results equal the referee model" % w)
            cav = {r["stayId"]: r["sensitiveTo"] for r in got["stays"] if r.get("sensitiveTo")}
            check(cav == c.get("caveats", {}), "%s: stored caveats equal the referee model" % w)


def check_supplement(policies):
    """data/supplement.json: facts added beside the frozen policy files. Returns its clauses for the quote check."""
    path = os.path.join(DATA, "supplement.json")
    if not os.path.exists(path):
        report("SKIP", "supplement.json not present")
        return []
    sup = load(path)
    refs = []
    for pid, t in sorted(sup.get("termYearsOffered", {}).items()):
        w = "supplement termYearsOffered %s" % pid
        pol = policies.get(pid)
        if not check(pol is not None, "%s: policy id exists" % w):
            continue
        years = t.get("years")
        check(isinstance(years, list) and years and years == sorted(set(years)) and all(y in (1, 2, 3) for y in years),
              "%s: years are sorted, unique and 1, 2 or 3" % w)
        check(isinstance(years, list) and pol["termYears"] in years,
              "%s: frozen termYears %s is among the offered years %s" % (w, pol["termYears"], years))
        check(isinstance(t.get("why"), str) and t["why"].strip() != "", "%s: says why" % w)
        if check_clause(w, t.get("clause"), {s["id"] for s in pol["sources"]}):
            refs.append((w, t["clause"]))
    for i, c in enumerate(sup.get("corrections", [])):
        w = "supplement corrections[%d]" % i
        pol = policies.get(c.get("policyId"))
        if not check(pol is not None, "%s: policy id %s exists" % (w, c.get("policyId"))):
            continue
        if not check(c.get("rule") in RULE_KEYS, "%s: rule %s is a RuleKey" % (w, c.get("rule"))):
            continue
        check(is_date(c.get("added")), "%s: added is a date" % w)
        check(isinstance(c.get("is"), str) and c["is"].strip() != "" and c.get("is") != c.get("was"), "%s: gives a new label" % w)
        labels = [x["section"] for x in pol["clauses"][c["rule"]] if x["page"] == c.get("page")]
        check(c.get("was") in labels, "%s: 'was' (%s) is the label of a %s clause on p.%s of %s (labels there: %s)"
              % (w, c.get("was"), c["rule"], c.get("page"), pol["id"], labels))
    return refs


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else None
    spec = importlib.util.spec_from_file_location("referee", os.path.join(DATA, "referee", "referee.py"))
    referee = None
    if spec and os.path.exists(spec.origin):
        referee = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(referee)
    ids = contract_ids()
    policies = {}
    for pid in ids:
        path = os.path.join(DATA, "policies", pid + ".json")
        if check(os.path.exists(path), "policies/%s.json exists" % pid):
            policies[pid] = check_policy(path, ids)
    for pid in ids:
        path = os.path.join(DATA, "examples", pid + ".json")
        if check(os.path.exists(path), "examples/%s.json exists" % pid):
            check_example_file(path, policies, referee)
    check_cases(policies, referee)
    supplement_refs = check_supplement(policies)

    sources = {}
    for p in policies.values():
        for s in p["sources"]:
            if s["id"] in sources:
                check(sources[s["id"]]["sha256"] == s["sha256"], "source %s: same hash in every policy" % s["id"])
            sources[s["id"]] = s
    if not folder or not os.path.isdir(folder):
        report("SKIP", "PDF folder %s not available: hash and quote checks skipped" % (folder or "(not given)"))
    else:
        for sid, s in sorted(sources.items()):
            pdf = os.path.join(folder, sid + ".pdf")
            if not os.path.exists(pdf):
                report("SKIP", "source %s: %s missing, hash and quotes skipped" % (sid, pdf))
                continue
            h = hashlib.sha256(open(pdf, "rb").read()).hexdigest()
            check(h == s["sha256"], "source %s: sha256 of %s matches" % (sid, os.path.basename(pdf)))
        pages = Pages(folder)
        refs = []
        for p in policies.values():
            for k in RULE_KEYS:
                refs += [("policies/%s %s" % (p["id"], k), c) for c in p["clauses"][k]]
            for a in p["coverAdditions"]:
                refs += [("policies/%s %s" % (p["id"], a["kind"]), c) for c in a["clauses"]]
        for pid in ids:
            path = os.path.join(DATA, "examples", pid + ".json")
            if os.path.exists(path):
                refs += [("examples/%s#%s" % (pid, e["id"]), e) for e in load(path)["examples"]]
        refs += supplement_refs
        for where, c in refs:
            found = quote_found(pages, c["sourceId"], c["page"], c["quote"])
            label = "%s: quote on %s p.%d: \"%s\"" % (where, c["sourceId"], c["page"], c["quote"][:60])
            if found is None:
                report("SKIP", label + " (no page text available)")
            else:
                check(found, label)
    print("summary: %(PASS)d passed, %(FAIL)d failed, %(WARN)d warnings, %(SKIP)d skipped" % counts)
    return 1 if counts["FAIL"] else 0


if __name__ == "__main__":
    sys.exit(main())
