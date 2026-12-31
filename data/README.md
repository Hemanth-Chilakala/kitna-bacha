# data

- `policies/<id>.json`: one `PolicyConfig` per configuration, each rule backed by a page and a short verbatim quote.
- `examples/<id>.json`: every numeric claim example printed in the source documents for these plans, with printed inputs and outputs and the assumptions needed to replay them.
- `referee/referee.py`: a small reference model written from the contract and the wordings. `referee/build_cases.py` writes `referee/cases.json` and stops if any hand-checked number disagrees.
- `supplement.json`: facts added after the evaluation was frozen (SBI Pro's policy lengths, one corrected section label). The policy files stay as they were scored; the app and `check.py` read both.
- `CHALLENGES.md`: features of the real policies that the model does not cover.
- `check.py`: `python3 data/check.py [SOURCES_DIR]` checks shapes, replays examples and cases, and, given the folder of source PDFs, checks hashes and that each quote is on its stated page.

The PDFs are not in the repository. Their SHA-256 hashes are in each policy's `sources`.
