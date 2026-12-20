// Fills in covers, details and market prices from Discogs.
// Run by GitHub Actions monthly (prices) and whenever you start it by hand.
//   node scripts/enrich.mjs            -> only records missing details
//   node scripts/enrich.mjs --prices   -> also refresh every price
import fs from 'node:fs';
import { discogs, releaseFacts, priceFor, sleep } from '../lib/discogs.mjs';

const refreshPrices = process.argv.includes('--prices');
const user = process.env.DISCOGS_USERNAME;
const files = ['collection', 'wishlist'];

for (const name of files) {
  const path = new URL(`../data/${name}.json`, import.meta.url);
  const doc = JSON.parse(fs.readFileSync(path, 'utf8'));
  const list = doc.records || doc.items;
  const cache = new Map();
  let n = 0;
  for (const rec of list) {
    if (!rec.releaseId) continue;
    const needDetails = !rec.enriched;
    const needPrice = name === 'collection' && (refreshPrices || !rec.price);
    if (!needDetails && !needPrice) continue;
    try {
      let facts = cache.get(rec.releaseId);
      if (!facts) {
        const { json } = await discogs(`/releases/${rec.releaseId}`);
        facts = releaseFacts(json);
        cache.set(rec.releaseId, facts);
        await sleep(1100);
      }
      const { lowest, forSale, ...keep } = facts;
      Object.assign(rec, keep, { forSale, enriched: true });
      if (name === 'collection' && needPrice) {
        const p = await priceFor(rec.releaseId, rec.mediaCondition, lowest);
        if (p) rec.price = p;
        await sleep(1100);
      }
      n++;
      if (n % 25 === 0) { fs.writeFileSync(path, JSON.stringify(doc, null, 1)); console.log(`${name}: ${n} done`); }
    } catch (e) {
      console.warn(`Skipped ${rec.artist} – ${rec.title}: ${e.message}`);
    }
  }
  doc.updated = new Date().toISOString();
  fs.writeFileSync(path, JSON.stringify(doc, null, 1));
  console.log(`${name}: updated ${n}`);
}

// Collection totals the way Discogs reports them (min / median / max).
if (user) {
  try {
    const { json } = await discogs(`/users/${user}/collection/value`);
    const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
    const stats = { updated: new Date().toISOString().slice(0, 10), discogsValue: { min: num(json.minimum), median: num(json.median), max: num(json.maximum) } };
    fs.writeFileSync(new URL('../data/stats.json', import.meta.url), JSON.stringify(stats, null, 1));
  } catch (e) { console.warn('Collection value skipped:', e.message); }
}
