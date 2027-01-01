// Reads plays from ListenBrainz, one calendar month (Detroit time) at a time.
// Free, and no key: only LISTENBRAINZ_USER in Vercel. Nothing before START is ever read.
export const START = '2027-01';
const TZ = 'America/Detroit';
const API = process.env.LISTENBRAINZ_API_URL || 'https://api.listenbrainz.org';
const PER_PAGE = 1000; // the most ListenBrainz gives at once

const user = () => (process.env.LISTENBRAINZ_USER || '').trim();
export const isSetUp = () => Boolean(user());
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

async function get(what) {
  let last = 'no answer';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1000 * attempt));
    try {
      const res = await fetch(`${API}/1/user/${encodeURIComponent(user())}/${what}`, { headers: { 'User-Agent': 'DoctorFoundsound/1.0' }, signal: AbortSignal.timeout(9000) });
      if (res.ok) return (await res.json()).payload.listens || [];
      if (res.status === 404) return null;
      last = `error ${res.status}`;
    } catch (e) { last = e.name === 'TimeoutError' ? 'timed out' : 'unreadable answer'; }
  }
  throw new Error(`ListenBrainz: ${last}`);
}

// What the phone sent wins; ListenBrainz's own match supplies the cover art.
function compact(l) {
  const t = l.track_metadata, m = t.mbid_mapping || {};
  const art = m.caa_id && m.caa_release_mbid ? `https://coverartarchive.org/release/${m.caa_release_mbid}/${m.caa_id}-250.jpg` : '';
  return [l.listened_at || 0, t.artist_name || '', t.track_name || '', t.release_name || '', art];
}

// { plays: [[time, artist, song, album, art], ...] newest first, now: same shape or null }
export async function playsIn(month) {
  const [y, m] = month.split('-').map(Number);
  const from = monthStart(y, m - 1), end = monthStart(y, m);
  const current = month === thisMonth();
  const playing = current ? get('playing-now').catch(() => null) : null;
  const plays = [], seen = new Set();
  // Newest first; each page starts just before the last one ended.
  for (let before = end, n = 0; n < 30; n++) {
    const listens = await get(`listens?count=${PER_PAGE}&max_ts=${before}`);
    if (!listens) throw new Error('ListenBrainz does not know that user. Check LISTENBRAINZ_USER in Vercel.');
    for (const l of listens) {
      const p = compact(l), k = `${p[0]}|${p[1]}|${p[2]}`;
      if (p[0] >= from && p[0] < end && !seen.has(k)) { seen.add(k); plays.push(p); }
    }
    const oldest = listens.at(-1)?.listened_at;
    if (!oldest || oldest <= from || oldest >= before) break;
    before = oldest;
  }
  const now = (await playing)?.[0];
  return { plays, now: now ? compact(now) : null };
}
