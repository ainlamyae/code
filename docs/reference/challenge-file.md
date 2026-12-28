# Challenge file

[Docs](../README.md) › Reference

One JSON file per problem, `data/challenges/<slug>.json`.

```jsonc
{
  "id": 252,                            // LeetCode problem number
  "title": "Meeting Rooms",
  "difficulty": "Easy",
  "description": ["Paragraph with `code` and **bold**."],
  "examples": [
    { "input": "intervals = [[7,10],[2,4]]", "output": "true", "explanation": "optional" }
  ],
  "constraints": ["`0 <= intervals.length <= 10^4`"],
  "followUp": "Optional note shown under the constraints.",
  "function": "canAttendMeetings",      // method the candidate implements
  "params": ["intervals"],              // parameter names, used to label inputs
  "starterCode": "class Solution:\n    def canAttendMeetings(self, intervals):\n        pass\n",
  "timeLimitMs": 5000,                  // limit per test case
  "hints": [                            // optional: the hints under the description, in practice
    "Two intervals sorted by start overlap if the second starts before the first ends.",
    "Checking every pair takes `O(n^2)`. Can you do better?",
    "Sort by start, then compare each interval with the next one."
  ],
  "solutions": [                        // optional: the solutions menu, in practice
    {
      "name": "Brute Force",
      "time": "O(n^2)",
      "space": "O(1)",
      "note": "may exceed the time limit",   // optional: shown after the name
      "code": "class Solution:\n    def canAttendMeetings(self, intervals):\n        n = len(intervals)\n        for i in range(n):\n            for j in range(i + 1, n):\n                a, b = intervals[i], intervals[j]\n                if min(a[1], b[1]) > max(a[0], b[0]):\n                    return False\n        return True\n"
    },
    {
      "name": "Sorting",
      "time": "O(n log n)",
      "space": "O(n)",
      "code": "class Solution:\n    def canAttendMeetings(self, intervals):\n        intervals.sort()\n        for a, b in zip(intervals, intervals[1:]):\n            if a[1] > b[0]:\n                return False\n        return True\n"
    }
  ],
  "testcases": [
    { "args": [[[7,10],[2,4]]], "expected": true, "hidden": false },
    { "args": [[]],             "expected": true, "hidden": true }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `id`, `title`, `difficulty` | yes | LeetCode number, heading, and Easy, Medium or Hard (shown beside the title) |
| `description`, `examples`, `constraints` | yes | Statement text. Backticks and `**bold**` are supported. An image is `![alt](data/challenges/images/<slug>-<n>.png)`: a paragraph of its own in `description`, or at the start of an example's `explanation`, which shows it above that example's input |
| `function`, `params` | yes | Method name and parameter names (a design problem has no `function`, and its params are `["operations", "arguments"]`) |
| `starterCode` | yes | Initial editor content |
| `testcases` | yes | `args` is the list of arguments, `expected` the answer, `hidden` marks cases that run only on Submit |
| `timeLimitMs` | no | Limit per test case. Default 5000 |
| `hints` | no | The hints under the description in practice, in order. Backticks are supported. `python -I tools/hints.py` adds them to every file |
| `solutions` | no | The solutions menu in practice, in order: `name` (unique), `time`, `space`, `code`, and an optional `note` shown after the name, e.g. `may exceed the time limit` |
| `followUp` | no | Extra note under the constraints |

How an answer is produced and checked (all optional; `assets/python/harness.py` describes each):

| Field | Meaning |
| --- | --- |
| `compare` | `"exact"` (default), `"unordered"` (a list in any order), `"unordered-deep"` (a list of lists, both in any order) or `"float"` (within 1e-5) |
| `types` | `{ "args": [...], "return": ... }` one entry per argument, `null` for a plain value: turns JSON into `ListNode`, `TreeNode` or graph `Node` and back: a list is `[1,2,3]`, a tree is level order `[3,9,20,null,null,15,7]`, a graph an adjacency list. `"float"` keeps a whole number such as `2.0` a float (JavaScript would send it as `2`) |
| `inPlace` | the index of the argument the method changes; that argument after the call is the answer |
| `design` | `true` for a class-design problem: `args` is `[operations, arguments]`, and the answer is the list of what each call returned |
| `checker` | Python source defining `check(args, result, expected)`, for problems with more than one right answer |
| `driver` | Python source defining `run(ns, method, args)`, for interactive APIs and anything else |

The harness has these in scope for the candidate's code: `typing`, `collections`, `heapq`, `bisect`, `math`, `itertools`, `functools`, and the classes `ListNode`, `TreeNode` and `Node`.
