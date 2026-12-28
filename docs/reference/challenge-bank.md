# Challenge bank

[Docs](../README.md) › Reference

Everything the site offers is in `data/`: three lists, the cheat sheet, and `data/challenges/` with one file per problem and their images in `data/challenges/images/`. The page loads the lists once, the cheat sheet when it is first opened, and each challenge file only when its problem is opened. The roadmap, the problem lists and the link buttons are drawn from them, with nothing hard-coded in the page, so a problem, a category or a link type is added by editing them:

- **`manifest.json`: the problems.** `{ "difficulties", "lists", "links", "ai", "problems" }`:
  - `difficulties`: their order in the summaries;
  - `lists`: the lists a problem can be on, in the order of the List menu. The page opens on the first, whose problems the roadmap counts; the other has bars of its own on the roadmap and in the progress;
  - `links`: the buttons of each problem, `{ "key", "icon", "title", "url" }`, where `url` is filled in from the problem's fields, e.g. `https://leetcode.com/problems/{slug}/`;
  - `ai`: the sites of the Ask AI menu, `{ "key", "title", "url", "ask" }`: `ask` is the address that takes the question as `{prompt}`; leave it out for a site that has none;
  - `problems`: in list order, `{ "id", "slug", "title", "category", "list", "difficulty", "minutes", "youtube" }`: `id` is the LeetCode number (used in addresses), `category` a category's slug, `list` one of the lists, `youtube` the video's id. A problem added without a challenge file opens with its links and an editor only.
- **`categories.json`: the roadmap**, `[{ "name", "slug", "x", "y", "after" }]`: `x` and `y` place the box on the map, `after` lists the slugs of the categories it follows (drawn as curves).
- **`assessment.json`: the assessment wheel's pool**, a list of challenge slugs.
- **`cheatsheet.json`: the cheat sheet**, `[{ "title", "items": [["code", "meaning"]] }]`, in the order shown.

`python -I tools/validate.py --data` checks all three lists against the challenge files: every category a problem or a curve names exists, slugs and ids are unique, every difficulty and list is listed, every link and AI site is complete, each problem's `id`, `title` and `difficulty` match its challenge file, every challenge in the pool has a file, every image a statement shows exists, every solution is complete and compiles, and `sitemap.xml` lists every practice page except the assessment challenges. It only reads. Run it after adding or changing a challenge or a problem.

Each challenge file has a few sample cases and a larger set of hidden edge cases, including maximum-size inputs. The expected answers were computed with reference solutions, which are kept out of the repository.

The solutions shown in practice are separate from those: 2,508 in all, stored in the challenge files. Each was run on its problem's cases in Pyodide: none gives a wrong answer, and one that is too slow or recurses too deeply for some cases carries a `note`. Anyone can read them, including those of the assessment challenges.

## Adding a challenge

1. Write `data/challenges/<slug>.json`, named by the problem's LeetCode slug (see [Challenge file](challenge-file.md); copy an existing file to start). Write the statement in your own words. Put its images, if any, in `data/challenges/images/` as `<slug>-<n>.png` or `.jpg`, and its `solutions`, if any, in the order the menu should show them.
2. Check it with a reference solution and a wrong one, kept outside the repository:
   `python -I tools/validate.py data/challenges/<slug>.json path/to/reference.py path/to/wrong.py`
   It checks the file's shape and runs every case through the page's own harness: the reference must pass every case well within the time limit, and the starter code and the wrong solution must each fail at least one. It does not run the file's own `solutions`, only checks that they are complete and compile: try them in the page.
3. Add its entry to `data/manifest.json` (`id`, `title` and `difficulty` as in the file, plus `slug`, `category`, `list`, `minutes`, `youtube`) and, unless it is an assessment challenge, its address to `sitemap.xml` (`?page=code-problem&amp;problem=<id>`), then run `python -I tools/validate.py --data`.
4. For the assessment wheel, also add its slug to `data/assessment.json`, and keep it out of `sitemap.xml`: its practice page is marked `noindex`, so search engines do not show it.
5. Open `http://localhost:8000/?page=code-problem&problem=<id>` (the challenge file's `id`) and try it.
