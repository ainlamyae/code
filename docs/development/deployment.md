# Deployment

[Docs](../README.md) › Development

The site is plain static files, so any static host works. For GitHub Pages:

1. Raise the release in `index.html`: every `?v=` on the site's scripts and style sheet, e.g. `?v=1.2` to `?v=1.3`, in the import map too. The page adds the same number to every file it loads afterwards (data, challenges, the harness, the Python worker), so browsers fetch the new copies instead of mixing them with cached old ones. `python -I tools/validate.py --data` fails if the numbers differ or the import map misses a module. A new file in `assets/js/` needs a line in the import map. Raise it after the last change to any of these files: a browser that already loaded a file under a number keeps that copy.
2. Push the repository to GitHub.
3. Open **Settings → Pages** and choose **Deploy from a branch**, branch `main`, folder `/ (root)`.
4. The site address is `https://ainlamyae.github.io/code/`. If you fork the project, or use a custom domain or another repository name, replace that address in:
   - `index.html` (canonical link, Open Graph, Twitter and JSON-LD tags)
   - `robots.txt`
   - `sitemap.xml`
   - `README.md`, `docs/guide/interview.md` and this page
5. Submit `https://ainlamyae.github.io/code/sitemap.xml` in Google Search Console and Bing Webmaster Tools.
