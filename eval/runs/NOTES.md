# How the sessions were run

28 December 2026, after `eval/FROZEN.json` (03:23 UTC).

- **Readers:** Opus 5.5 read all four configurations first. Astra 6.3 read them separately with the same brief and did not see the first reading or `data/`. This differs from the frozen plan, in which a challenger sees the first reading; two blind readings are the stricter test.
- **Questions:** Opus 5.5, Haiku 5.5, Astra 6.3 and Gemini Helium, all at high effort. Each tool used one session per document, so 3 to 5 questions about the same document share a session. Each answer was saved before the next question file was opened. The frozen plan had one session per question, so an earlier question could have influenced a later one about the same document.
- **Setting:** the tools ran as agents that can open files. A chat window may behave differently.
- **Stopped runs:** Gemini 4 Hydrogen sessions were started first, then stopped at the owner's request and replaced by Gemini Helium. None of their answers had been scored. They are not reported.
- **Not a ranking:** every tool got every payout right, so this evaluation does not separate them.
- **Who settled the two conflicts:** the project lead, not a third reader. The value chosen, `not_stated`, is also the one the engine can represent. The first reading (`illness_or_injury`) would have blocked the export. See `resolutions/`.
