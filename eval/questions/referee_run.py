#!/usr/bin/env python3
"""Expected answers for eval/questions/timelines.json from data/referee/referee.py.

python3 -I eval/questions/referee_run.py   writes eval/questions/expected.json
"""
import importlib.util, json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location("referee", os.path.join(ROOT, "data", "referee", "referee.py"))
referee = importlib.util.module_from_spec(spec); spec.loader.exec_module(referee)
load = lambda p: json.load(open(os.path.join(ROOT, p), encoding="utf-8"))
questions = load("eval/questions/timelines.json")["questions"]
out = []
for q in questions:
    sc = q["scenario"]
    res = referee.simulate(load("data/policies/%s.json" % sc["policyId"]), sc)
    out.append({"id": q["id"], "policyId": sc["policyId"],
                "stays": [{"id": r["stayId"], "status": r["status"], "payout": r["payout"], "sensitiveTo": r["sensitiveTo"]} for r in res["stays"]],
                "total": res["totalPayout"]})
with open(os.path.join(ROOT, "eval", "questions", "expected.json"), "w", encoding="utf-8") as f:
    json.dump({"about": "Expected payouts from data/referee/referee.py (our own reference model). Written by eval/questions/referee_run.py.", "answers": out}, f, indent=2)
    f.write("\n")
for a in out:
    print(a["id"], a["policyId"], " ".join("%s=%s(%s)" % (s["id"], s["payout"], s["status"]) for s in a["stays"]), "total", a["total"])
