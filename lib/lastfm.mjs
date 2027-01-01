// Reads plays from Last.fm, one calendar month (Detroit time) at a time.
// Needs LASTFM_API_KEY and LASTFM_USER in Vercel. Nothing before START is ever read.
export const START = '2027-01';
const TZ = 'America/Detroit';
const API = process.env.LASTFM_API_URL || 'https://ws.audioscrobbler.com/2.0/';
const NO_ART = '2a96cbd8b46e442fc41c2b86b821562f'; // Last.fm's blank star picture
const PARALLEL = 4;

export const isSetUp = () => Boolean(process.env.LASTFM_API_KEY && process.env.LASTFM_USER);
export const thisMonth = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7);

// Unix seconds of local midnight on the 1st of a month (monthIndex may run past 11).
export function monthStart(year, monthIndex) {
  const utc = Date.UTC(year, monthIndex, 1);
  for (const offset of [4, 5]) { // EDT, EST
    const t = utc + offset * 3600e3;
    const p = new Date(t).toLocaleString('en-CA', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
    if (Number(p) === 0) return t / 1000;
  }
  return utc / 1000 + 5 * 3600;
}

async function page(from, to, n) {
  const url = `${API}?${new URLSearchParams({ method: 'user.getrecenttracks', user: process.env.LASTFM_USER.trim(), api_key: process.env.LASTFM_API_KEY.trim(), format: 'json', limit: 200, page: n, from, to })}`;
  let last = 'no answer';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 600 * attempt));
    let body;
    try { body = await (await fetch(url, { headers: { 'User-Agent': 'DoctorFoundsound/1.0' }, signal: AbortSignal.timeout(8000) })).json(); }
    catch (e) { last = e.name === 'TimeoutError' ? 'timed out' : 'unreadable answer'; continue; }
    if (body?.recenttracks) return body.recenttracks;
    last = body?.message || 'unknown error';
    if (body?.error === 10 || body?.error === 26) throw new Error('Last.fm rejected the API key. Check LASTFM_API_KEY in Vercel.');
    if (body?.error === 6) throw new Error('Last.fm does not know that user. Check LASTFM_USER in Vercel.');
    if (body?.error === 17) throw new Error('Recent listening is hidden on Last.fm. Turn it off in Last.fm Settings, under Privacy.');
  }
  throw new Error(`Last.fm: ${last}`);
}

const list = (t) => (Array.isArray(t) ? t : t ? [t] : []); // a single play comes back as an object
const art = (t) => {
  const u = list(t.image).at(-1)?.['#text'] || '';
  return u && !u.includes(NO_ART) ? u : '';
};
const compact = (t) => [Number(t.date?.uts) || 0, t.artist?.['#text'] || t.artist?.name || '', t.name || '', t.album?.['#text'] || '', art(t)];

// { plays: [[time, artist, song, album, art], ...] newest first, now: same shape or null }
export async function playsIn(month) {
  const [y, m] = month.split('-').map(Number);
  const from = monthStart(y, m - 1), to = monthStart(y, m) - 1;
  const first = await page(from, to, 1);
  const pages = [first];
  const total = Number(first['@attr']?.totalPages) || 1;
  for (let n = 2; n <= total; n += PARALLEL) {
    pages.push(...await Promise.all(Array.from({ length: Math.min(PARALLEL, total - n + 1) }, (_, i) => page(from, to, n + i))));
  }
  const all = pages.flatMap((p) => list(p.track));
  const playing = all.find((t) => t['@attr']?.nowplaying === 'true');
  // A song finishing mid-read shifts the pages, so the same play can show up twice.
  const seen = new Set();
  const plays = all.filter((t) => t['@attr']?.nowplaying !== 'true').map(compact)
    .filter((p) => p[0] >= from && p[0] <= to && !seen.has(`${p[0]}|${p[1]}|${p[2]}`) && seen.add(`${p[0]}|${p[1]}|${p[2]}`))
    .sort((a, b) => b[0] - a[0]);
  return { plays, now: playing && month === thisMonth() ? compact(playing) : null };
}
