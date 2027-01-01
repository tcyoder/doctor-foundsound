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

## Adding records from the site

In Vercel, open the project, then Settings → Environment Variables, add these three, and redeploy:

- `DISCOGS_TOKEN`: the same Discogs token as above
- `GITHUB_TOKEN`: a fine-grained GitHub token (github.com/settings/personal-access-tokens → Generate new token) with access to only this repo and **Contents: Read and write**
- `EDIT_KEY`: any phrase you like. You type it once on your phone to unlock adding. If you forget it, look it up here.

Records you add are saved as commits to `data/`, so every change has history and can be undone.

## Listening

The Listening tab charts Apple Music plays from January 1, 2027 on. FastScrobbler on the iPhone sends plays to Last.fm, and `api/listening.js` reads them from there one month at a time. To connect it, add these in Vercel and redeploy:

- `LASTFM_API_KEY`: a free key from last.fm/api/account/create
- `LASTFM_USER`: your Last.fm username

Anyone with the site's address can see this tab, including recent plays.
