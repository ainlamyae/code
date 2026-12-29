# Project structure

[Docs](../README.md) › Development

```
.
├── index.html                  application page
├── 404.html                    not-found page
├── favicon.ico                 favicon
├── site.webmanifest            web app manifest
├── sw.js                       opens the app without Internet, when Works offline is on
├── robots.txt                  crawler rules
├── sitemap.xml                 sitemap: the home, license and privacy pages and every practice page but the assessment challenges
├── LICENSE                     license and notices
├── README.md
├── .editorconfig
├── .gitattributes              line endings of the hook
├── .gitignore
├── .nojekyll                   serve files as they are on GitHub Pages
├── assets/
│   ├── css/
│   │   ├── styles.css          styles
│   │   └── google.css          styles of the account menu, forms and progress cards
│   ├── js/
│   │   ├── main.js             starts the app
│   │   ├── core/               what every page needs
│   │   │   ├── state.js        the problem on the page and other shared values
│   │   │   ├── utils.js        small helpers, browser storage
│   │   │   ├── catalog.js      practice data: manifest, categories, link buttons
│   │   │   ├── router.js       pages, addresses, Back and Forward
│   │   │   ├── fullscreen.js   full screen
│   │   │   └── version.js      the version, written by tools/version.cjs
│   │   ├── coding/             the coding page
│   │   │   ├── problem.js      loads and shows a problem
│   │   │   ├── editor.js       code editor, indent guides
│   │   │   ├── python-mode.js  the colors of Python code
│   │   │   ├── typing.js       closing brackets, Backspace, Enter, Tab
│   │   │   ├── runner.js       Run and Submit
│   │   │   ├── results.js      Testcase and Test Result tabs
│   │   │   ├── solutions.js    solutions menu, Reset
│   │   │   ├── ask-ai.js       Ask AI menu
│   │   │   ├── cheat-sheet.js  Python cheat sheet
│   │   │   ├── tutorial.js     the problem's video
│   │   │   ├── board.js        marker board
│   │   │   ├── timer.js        timer
│   │   │   └── panes.js        resizable panes, and one at a time on a phone
│   │   ├── google/             signing in and the solves in the Ledger spreadsheet
│   │   │   ├── config.js       the Google Cloud project's public ids
│   │   │   ├── auth.js         sign-in and its token
│   │   │   ├── account.js      account icon and menu
│   │   │   ├── drive.js        choosing and renaming the spreadsheet
│   │   │   ├── sheets.js       reads and writes the spreadsheet
│   │   │   ├── leetcode.js     the solves
│   │   │   ├── leetcode-form.js            logs, edits and deletes a solve
│   │   │   ├── offline.js      Works offline: the kept files and the solves to send
│   │   │   └── ui.js           messages, dates and busy buttons
│   │   ├── modes/              the pages before the coding page
│   │   │   ├── gate.js         shows one page at a time, with its title and ‹ Back
│   │   │   ├── home.js, dial.js            mode dial, privacy page
│   │   │   ├── license.js                  license page, made from LICENSE
│   │   │   ├── assessment.js, wheel.js     rules, challenge wheel, start
│   │   │   ├── cheat-watch.js              cheat count: leaving the window, copy, cut and paste
│   │   │   ├── report.js                   Finish and the assessment report
│   │   │   ├── practice.js, roadmap.js     the practice page and its roadmap
│   │   │   ├── progress.js                 progress cards and daily heatmap
│   │   │   └── search.js, problem-list.js  search box, problem tables and filters
│   │   └── workers/pyodide-worker.js       Python worker
│   ├── python/harness.py       test harness, run inside Pyodide and by tools/validate.py
│   └── img/                    icons and social preview image
├── data/
│   ├── manifest.json           the problems, their difficulties and link buttons
│   ├── categories.json         the roadmap's categories
│   ├── assessment.json         the assessment wheel's challenge slugs
│   ├── cheatsheet.json         the Python cheat sheet
│   └── challenges/
│       ├── <slug>.json         one file per challenge: statement, tests, hints and solutions
│       └── images/             the statements' images (<slug>-<n>)
├── tools/
│   ├── validate.py             checks a challenge file against reference and wrong solutions,
│   │                           and with --data the lists, images, solutions and sitemap
│   ├── hints.py                adds the hints to the challenge files
│   ├── offline.py              downloads the editor, Python and videos, and serves the app offline
│   ├── version.cjs             counts the version and writes the changelog
│   └── hooks/post-commit       runs version.cjs after each commit
├── tests/
│   ├── browser.mjs             drives the site in headless Chrome
│   ├── editor.json             typing and coloring cases for the editor
│   └── google-stub.js          stands in for Google in the tests
├── offline/                    made by offline.py, ignored by git: videos/<slug>.mp4, vendor/, venv/
└── docs/
    ├── README.md               list of the documents
    ├── guide/                  features, interviews, offline use
    ├── reference/              addresses, the challenge bank and its files
    ├── development/            how it works, this list, deployment, versions
    ├── V-MODEL.md              requirements, design and test plan
    └── changelog.md            every commit with its version
```
