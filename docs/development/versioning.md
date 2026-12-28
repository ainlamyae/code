# Versions

[Docs](../README.md) › Development

Every commit has a version, `MAJOR.MINOR.PATCH`, counted from the commit messages by `tools/version.cjs`. The site shows the latest at the bottom of each page, and [docs/changelog.md](../changelog.md) lists them all.

| Commit message | Raises | Example |
| --- | --- | --- |
| `type!:`, or a `BREAKING CHANGE:` line | Major | 3.6.2 → 4.0.0 |
| `feat:` | Minor | 3.6.2 → 3.7.0 |
| Anything else (`fix:`, `docs:`, `test:`, ...) | Patch | 3.6.2 → 3.6.3 |

Version 0 is the coding interview, 1 added code practice, and 2 added Google sign-in and progress tracking.

A hook writes `assets/js/core/version.js` and the changelog into each commit. Turn it on once in every clone (it needs Node.js): `git config core.hooksPath tools/hooks`.
