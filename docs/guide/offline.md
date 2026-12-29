# Offline use

[Docs](../README.md) › Guide

`tools/offline.py` downloads what the page normally takes from the Internet (the editor, Python and the YouTube videos) and then runs the app without a connection.

**1. Install what the download needs** (once): Python 3, ffmpeg, and Node.js or Deno. On Windows:

```bash
winget install Gyan.FFmpeg
winget install OpenJS.NodeJS
```

**2. Download everything** (once, with Internet). The videos of the 250 essential problems come first, about 3 GB; those of the 518 extra ones add about 5 GB. It can take many hours. Stop it at any time with Ctrl+C; the same command continues where it stopped and retries what failed.

```bash
python -I tools/offline.py download
```

**3. Use the app** (any time, no Internet). This opens <http://localhost:8765> and needs only Python 3.

```bash
python -I tools/offline.py serve
```

`python -I tools/offline.py status` shows what is downloaded and what is missing.

| Option of `download` | Effect |
| --- | --- |
| `--first <category>` | Starts with one category, then does the rest, e.g. `--first 2-d-dynamic-programming`. The names are the slugs in `data/categories.json` |
| `--limit <n>` | Fetches at most `n` videos now |
| `--height <pixels>` | Largest video height: 480 by default, 360 for smaller files, 720 for sharper ones. Videos already downloaded are kept; delete one to fetch it at another size |
| `--jobs <n>` | Videos downloaded at the same time: 2 by default. More can make YouTube refuse downloads |
| `--no-videos` | Only the editor and Python |
| `--cookies-from-browser <browser>` | Uses that browser's YouTube sign-in, for when YouTube asks to confirm you are not a bot |

- **Video names:** each video is named like its challenge file: `offline/videos/two-sum.mp4` for `data/challenges/two-sum.json`.
- **Tutorial box:** it plays the downloaded video, with no ads, at 1.25× speed. A video that is not downloaded yet plays from YouTube, or the box says that it needs Internet.
- **Differences offline:** 🎥 opens the local video, or YouTube if it is not downloaded yet. The NeetCode and LeetCode buttons and the Ask AI menu are left out because they need Internet. Code saved at another address, such as the live site or port 8000, does not appear here. If port 8765 is taken, use `serve --port <number>`.
- **Keep `offline/` out of the repository:** git ignores it.
