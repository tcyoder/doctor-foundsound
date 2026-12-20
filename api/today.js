// Album of the day, for the Home Screen widget.
// GET /api/today  ->  { title, artist, year, section, cover, url }
// Uses the same pick as the website, so they always match.
import fs from 'node:fs';
import path from 'node:path';

const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export default function handler(req, res) {
  const { records } = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/collection.json'), 'utf8'));
  const key = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
  const list = [...records].sort((a, b) => a.id.localeCompare(b.id));
  const r = list[hash(key) % list.length];
  const host = `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=3600');
  res.json({
    date: key,
    title: r.title,
    artist: r.artist,
    year: r.year,
    section: r.section,
    cover: r.customCover ? new URL(r.customCover, host).href : r.cover || null,
    url: `${host}/#/r/${encodeURIComponent(r.id)}`,
  });
}
