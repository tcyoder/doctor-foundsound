// One month of Apple Music plays, by way of Last.fm.
// GET /api/listening?month=2027-01  ->  { month, plays, now }
import { playsIn, isSetUp, thisMonth, START } from '../lib/lastfm.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSetUp()) return res.status(503).json({ setup: true, error: 'LASTFM_API_KEY and LASTFM_USER are not set in Vercel yet.' });
  const month = String(req.query.month || thisMonth());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < START || month > thisMonth()) return res.status(400).json({ error: 'No such month' });
  try {
    const data = await playsIn(month);
    // Finished months barely change, so Vercel keeps them for a day. This month stays fresh.
    res.setHeader('Cache-Control', month === thisMonth() ? 's-maxage=60' : 's-maxage=86400, stale-while-revalidate=604800');
    res.json({ month, ...data });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
}
