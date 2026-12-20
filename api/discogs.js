// Discogs lookups for the Add screen. Only a few read-only paths are allowed.
import { discogs } from '../lib/discogs.mjs';
import { requireEditor } from '../lib/auth.mjs';

const ALLOWED = [/^\/database\/search\?/, /^\/masters\/\d+\/versions(\?|$)/, /^\/masters\/\d+$/, /^\/releases\/\d+$/];

export default async function handler(req, res) {
  if (!requireEditor(req, res)) return;
  const p = String(req.query.path || '');
  if (!ALLOWED.some((re) => re.test(p))) return res.status(400).json({ error: 'Not allowed' });
  if (!process.env.DISCOGS_TOKEN) return res.status(503).json({ error: 'DISCOGS_TOKEN is not set in Vercel yet.' });
  try {
    const { json } = await discogs(p);
    res.setHeader('Cache-Control', p.startsWith('/database') ? 'private, max-age=60' : 'private, max-age=3600');
    res.json(json);
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message });
  }
}
