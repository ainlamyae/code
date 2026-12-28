# How it works

[Docs](../README.md) › Development

```
Browser
 ├── index.html ── assets/js/main.js       starts the app; imports:
 │                   core/                 shared state, data lists, addresses, full screen, version
 │                   modes/                dial, assessment, practice, progress, report, license
 │                   coding/               problem, editor, runs, results, menus, cheat sheet, marker
 │                   google/               sign-in, solves, Works offline
 │                 fetch ─► data/*.json                problems, categories, assessment, cheat sheet
 │                 fetch ─► data/challenges/*.json     statement, starter code, tests, hints, solutions
 │                 fetch ─► LICENSE                    the license page
 │
 ├── Web Worker ── assets/js/workers/pyodide-worker.js
 │                 └── Pyodide (from CDN, or offline/) + assets/python/harness.py
 │                     runs the candidate's code once per test case
 │
 ├── localStorage                          code, timers, assessment reports
 │
 └── only after signing in
     ├── Google Sheets and Drive           your solves, in your own spreadsheet
     └── sw.js                             with Works offline on: opens the app without Internet
```

1. The page loads a challenge JSON file.
2. On Run or Submit, the editor code and the test arguments are sent to a Web Worker.
3. `harness.py` executes the code, calls `Solution.<function>(*args)` for each case, and captures the return value and stdout.
4. The page compares each result with the expected value and shows the verdict.
5. If a test takes longer than `timeLimitMs`, the worker is stopped and replaced with a fresh one.
6. In practice, when you are signed in, an accepted Submit of your own code is saved to your spreadsheet.

Candidates write a `class Solution` with the method named in the challenge. A plain top-level function with the same name also works.
