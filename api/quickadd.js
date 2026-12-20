// One-tap wish list adds from the iPhone Share sheet (an Apple Shortcut posts here).
// POST { input }  with header X-Lab-Key: <EDIT_KEY>
// input can be: a Discogs release/master link, an Apple Music or Spotify album link,
// any web page link, or plain text like "white stripes elephant".
// Replies in plain text so the Shortcut can show it as a notification.
import { discogs, newRecord, priceFor } from '../lib/discogs.mjs';
import { updateFile, readFile } from '../lib/store.mjs';
import { isEditor } from '../lib/auth.mjs';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
const tidy = (s) => String(s || '')
  .replace(/\s*[([][^)\]]*(remaster|deluxe|edition|anniversary|expanded|bonus|version|explicit)[^)\]]*[)\]]/gi, '')
  .replace(/\s+-\s+(single|ep)$/i, '')
  .replace(/\s+/g, ' ').trim();
const meta = (html, prop) => (html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)`, 'i')) || [])[1];
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"');

// Work out { releaseId } (exact) or { masterId } or { artist, album } or { q } from the input.
async function understand(input) {
  const text = String(input || '').trim();
  const url = (text.match(/https?:\/\/\S+/) || [])[0];
  if (!url) return { q: text };

  let m;
  if ((m = url.match(/discogs\.com\/(?:[^/]+\/)?release\/(\d+)/))) return { releaseId: Number(m[1]) };
  if ((m = url.match(/discogs\.com\/(?:[^/]+\/)?master\/(\d+)/))) return { masterId: Number(m[1]) };

  if ((m = url.match(/music\.apple\.com\/.*\/album\/[^/]*\/(?:id)?(\d+)/))) {
    const r = await fetch(`https://itunes.apple.com/lookup?id=${m[1]}&entity=album`).then((x) => x.json()).catch(() => null);
    const a = r?.results?.find((x) => x.collectionName) || r?.results?.[0];
    if (a) return { artist: a.artistName, album: tidy(a.collectionName) };
  }

  // Spotify and everything else: read the page's own title.
  const html = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' } }).then((x) => x.text()).catch(() => '');
  if (/spotify\.com\/album/.test(url)) {
    const title = decode(meta(html, 'og:title'));
    const artist = decode((meta(html, 'og:description') || '').split('·')[0]).trim();
    if (title) return { artist, album: tidy(title) };
  }
  const t = decode(meta(html, 'og:title') || (html.match(/<title>([^<]*)/i) || [])[1] || '');
  const leftover = text.replace(url, '').trim();
  return { q: tidy(t.split(/\s[|–—]\s/)[0]) || leftover || url };
}

// Turn that into a Discogs release to save.
async function findRelease(what) {
  if (what.releaseId) return { releaseId: what.releaseId, anyPressing: false };
  if (what.masterId) {
    const { json } = await discogs(`/masters/${what.masterId}`);
    return { releaseId: json.main_release, masterId: what.masterId, anyPressing: true };
  }
  const params = what.album
    ? `artist=${encodeURIComponent(what.artist || '')}&release_title=${encodeURIComponent(what.album)}`
    : `q=${encodeURIComponent(what.q)}`;
  for (const type of ['master', 'release']) {
    const { json } = await discogs(`/database/search?type=${type}&format=Vinyl&per_page=5&${params}`);
    const hit = json.results?.[0];
    if (hit && type === 'master') {
      const { json: master } = await discogs(`/masters/${hit.id}`);
      return { releaseId: master.main_release, masterId: hit.id, anyPressing: true };
    }
    if (hit) return { releaseId: hit.id, anyPressing: false };
  }
  // Artist + album found nothing on vinyl; try the words loosely.
  if (what.album) return findRelease({ q: `${what.artist || ''} ${what.album}` });
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  if (req.method !== 'POST') return res.status(405).end('Use POST');
  if (!isEditor(req)) return res.status(401).end('ACCESS DENIED. Check the lab key in your Shortcut.');
  const input = typeof req.body === 'string' ? req.body : req.body?.input ?? req.body?.text ?? req.body?.url;
  if (!input) return res.status(400).end('Nothing was shared. Try sharing an album page or typing an album.');

  try {
    const what = await understand(input);
    const found = await findRelease(what);
    if (!found) return res.end(`No vinyl found on Discogs for "${what.album || what.q}". Try typing artist and album.`);

    const [{ doc: wish }, { doc: col }] = await Promise.all([readFile('wishlist.json'), readFile('collection.json')]);
    const already = (wish.items || []).find((x) => x.releaseId === found.releaseId || (found.masterId && x.masterId === found.masterId));
    if (already) return res.end(`Already on the wish list: ${already.artist} – ${already.title}`);
    const owned = (col.records || []).some((x) => x.releaseId === found.releaseId || (found.masterId && x.masterId === found.masterId));

    const { json: release } = await discogs(`/releases/${found.releaseId}`);
    const rec = newRecord(release, { dateAdded: today(), notes: '', anyPressing: found.anyPressing });
    rec.lowest = rec._lowest; delete rec._lowest;
    rec.price = await priceFor(found.releaseId, null, rec.lowest);
    rec.id = `w${found.releaseId}`;
    if (found.masterId && !rec.masterId) rec.masterId = found.masterId;

    await updateFile('wishlist.json', (doc) => { (doc.items ||= []).push(rec); }, `Wish list: ${rec.artist} – ${rec.title}`);
    res.end(`SPECIMEN REQUESTED: ${rec.artist} – ${rec.title}${found.anyPressing ? ' (any pressing)' : ` (${rec.label} ${rec.catno})`}${owned ? '. Note: you already own a copy.' : ''}`);
  } catch (e) {
    res.status(500).end(`The experiment failed: ${e.message}`);
  }
}
