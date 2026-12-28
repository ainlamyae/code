<div align="center">

<img src="assets/img/icon-192.png" alt="Code logo" width="96" height="96">

# Code

**A Python coding assessment that runs entirely in the browser.**
No server, no database, no API keys. Host it on GitHub Pages.

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Static site](https://img.shields.io/badge/site-static-blue)
![Python 3](https://img.shields.io/badge/python-3%20(Pyodide)-yellow)

[Live demo](https://ainlamyae.github.io/code/) · [Add a challenge](docs/reference/challenge-bank.md#adding-a-challenge) · [Documentation](docs/README.md)

</div>

---

## Overview

Code gives a candidate a familiar problem-solving screen: the problem statement on the left, a Python editor on the top right, and the test cases and results on the bottom right. The candidate writes a solution, runs it against the sample cases, and submits it against a larger set of hidden cases.

Everything is static files. Python runs in the candidate's browser through [Pyodide](https://pyodide.org) (CPython compiled to WebAssembly), so the project can be hosted for free and needs no backend.

## Features

- **Two modes:** a timed assessment with a challenge wheel and a report, or free practice with a roadmap.
- **250 essential problems and 518 extra ones** with statements, tests, hints and 2,508 solutions.
- **Real Python 3** in the browser: Run tests the samples, Submit also the hidden cases.
- **Practice tools:** solutions menu, Ask AI, cheat sheet, marker, search and filters.
- **Your progress (optional):** sign in with Google to keep your solves in your own spreadsheet.
- **Phone layout**, and full use without Internet.

See [all features](docs/guide/features.md).

## Quick start

**Prerequisite:** any static file server. Python 3 is enough.

```bash
git clone https://github.com/ainlamyae/code.git
cd code
python -m http.server 8000
```

Open <http://localhost:8000>.

> Opening `index.html` by double-clicking it does not work. Browsers block `fetch` on `file://`, so the challenge files cannot load. Always serve the folder.

## Documentation

| Guide | Reference | Development |
| --- | --- | --- |
| [Features](docs/guide/features.md) | [Addresses](docs/reference/addresses.md) | [How it works](docs/development/architecture.md) |
| [Using it in an interview](docs/guide/interview.md) | [Challenge bank](docs/reference/challenge-bank.md) | [Project structure](docs/development/project-structure.md) |
| [Offline use](docs/guide/offline.md) | [Challenge file](docs/reference/challenge-file.md) | [Deployment](docs/development/deployment.md) |
| | | [Versions](docs/development/versioning.md) and [changelog](docs/changelog.md) |
| | | [V-model](docs/V-MODEL.md) |

## Browser support

A current version of Chrome, Edge, Firefox or Safari with JavaScript and WebAssembly enabled (Chrome or Edge 89, Firefox 108, Safari 16.4 or later, for import maps). Full-screen mode needs a browser that supports the Fullscreen API. iPhone Safari has no Fullscreen API, so the page runs in a normal window there.

## Contributing

Contributions are welcome, especially new challenges.

1. Fork the repository and create a branch.
2. Add or change files, following [`.editorconfig`](.editorconfig).
3. For a new challenge, verify the expected answers with an independent reference solution, keep inputs within the stated constraints, and include edge cases and maximum-size inputs.
4. Run the site locally and check the change with a correct solution and a wrong one. Then run `node tests/browser.mjs` (Node.js 22 or later, and Chrome or Edge): it opens the site in a hidden browser and checks navigation, the editor, runs, the menus, the marker and the assessment in under a minute.
5. Open a pull request that describes the change and why.

## License

See [LICENSE](LICENSE).
