# Doctor Foundsound

Vinyl Boy Labs. A personal vinyl collection site, made for iPhone. It runs on Vercel for free, and the data lives in this repo.

## What's in here

- `index.html`, `app.js`, `app.css`: the website
- `data/collection.json`: every record (imported from Discogs, then enriched)
- `data/wishlist.json`: the wish list
- `api/today.js`: album of the day as JSON (`/api/today`), for the Home Screen widget
- `scripts/import-discogs-csv.mjs`: re-imports a Discogs CSV export, keeping covers, prices and edits
- `scripts/enrich.mjs` and `.github/workflows/discogs.yml`: pulls covers, details and prices from Discogs on the 1st of every month, or whenever you run it by hand

## One-time setup

1. Get a Discogs token at discogs.com → Settings → Developers → **Generate new token**.
2. In this repo on GitHub, go to Settings → Secrets and variables → Actions → **New repository secret**. Set Name to `DISCOGS_TOKEN` and Value to the token.
3. Go to the Actions tab, open **Update from Discogs**, and choose **Run workflow** with "Refresh every price too" ticked. It takes about 15 minutes the first time.
4. In Vercel, choose Add New → Project, import this repo, and deploy with the default settings.
5. On your iPhone, open the site in Safari, then tap Share → **Add to Home Screen**.
