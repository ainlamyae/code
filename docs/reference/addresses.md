# Addresses

[Docs](../README.md) › Reference

Every step of both modes has an address of its own:

| Step | Assessment | Practice |
| --- | --- | --- |
| 1 | the site's own address (the dial) | the site's own address (the dial) |
| 2 | `?page=code-rules` (the rules, and the wheel, whose challenges are named only once the rules are agreed to) | `?page=code-practice` (the roadmap) |
| 3 | `?page=code-rules&challenge=<id>` (the same page, once the wheel has stopped) | `?page=code-practice&category=<slug>` (the same page, at that category's problems), e.g. `graphs`, `1-d-dynamic-programming` |
| 4 | `?page=code-assessment&challenge=<id>` | `?page=code-problem&problem=<LeetCode number>`, e.g. `1` (Two Sum) |
| 5 | `?page=code-report&challenge=<id>&report=<time>` (one report, e.g. `20261226-132530`) | |

- Each step is a new history entry, so the browser's Back and Forward move through the steps. **‹ Back** at the top left does the same: it is the browser's Back when the page was opened from the step before, and opens that step otherwise (after a link was opened directly).
- Roadmap boxes and problem names are links: Ctrl-click or the middle button opens them in a new tab, and their address can be copied.
- A reload, or an address opened directly, shows the same page. An address that cannot be shown as it is changes in place to the nearest one: an unknown page opens the dial, an unknown category or problem the roadmap.
- The practice page takes `&category=<slug>`, `&difficulty=<Easy, Medium or Hard>` and `&list=<All or Extra>` (Essential without it), which choose what its list shows, and `&search=<text>`, which they narrow. The earlier address `?page=code-category` opens the same list.
- An assessment cannot be resumed from an address, because full screen needs the candidate's click on **Begin** (or **I Agree and Begin** for a fixed challenge). `?page=code-assessment&challenge=<id>` opens the rules of that challenge, and Back or Forward during an assessment reloads the page at that address. The code and the timer are kept, so agreeing again continues where the candidate was.
