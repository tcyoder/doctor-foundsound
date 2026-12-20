// Turns a Discogs collection export (CSV) into data/collection.json.
// Usage: node scripts/import-discogs-csv.mjs path/to/export.csv
// Keeps anything already enriched (covers, prices, your edits) for records that are still in the export.
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';

const file = process.argv[2];
if (!file) { console.error('Give the CSV path'); process.exit(1); }

const SECTION_NAMES = { 'Main Collection': 'Standard', 'Uncategorized': 'Standard' };
const cleanArtist = (s) => s.replace(/\s\(\d+\)/g, '').trim();
const sortKey = (s) => s.toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9 ]/g, '').trim();
const uniqList = (s) => [...new Set(s.split(', ').map((x) => x.trim()).filter(Boolean))].join(', ');

const rows = parse(fs.readFileSync(file, 'utf8'), { columns: true, skip_empty_lines: true });
const outPath = new URL('../data/collection.json', import.meta.url);
const existing = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')) : { records: [] };
const byId = new Map(existing.records.map((r) => [r.id, r]));

const seen = {};
const records = rows.map((row) => {
  const rid = Number(row.release_id);
  seen[rid] = (seen[rid] || 0) + 1;
  const id = `d${rid}-${seen[rid]}`;
  const artist = cleanArtist(row.Artist);
  const fresh = {
    id,
    releaseId: rid,
    artist,
    artistSort: sortKey(artist),
    title: row.Title.trim(),
    label: uniqList(row.Label),
    catno: row['Catalog#'].split(', ')[0],
    format: row.Format.trim(),
    year: Number(row.Released) || null,
    section: SECTION_NAMES[row.CollectionFolder] || row.CollectionFolder,
    dateAdded: row['Date Added'].slice(0, 10),
    rating: Number(row.Rating) || null,
    mediaCondition: row['Collection Media Condition'] || null,
    sleeveCondition: row['Collection Sleeve Condition'] || null,
    notes: row['Collection Notes'] || '',
  };
  const old = byId.get(id) || {};
  // Your edits and enrichment win over the export.
  return { ...fresh, ...old, id };
});

const doc = { updated: new Date().toISOString(), records };
fs.writeFileSync(outPath, JSON.stringify(doc, null, 1));

const counts = records.reduce((a, r) => ((a[r.section] = (a[r.section] || 0) + 1), a), {});
const dupes = Object.entries(seen).filter(([, n]) => n > 1);
console.log(`${records.length} records`, counts);
console.log('Listed more than once:', dupes.map(([rid]) => records.find((r) => r.releaseId == rid).title));
