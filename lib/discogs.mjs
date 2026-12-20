// Small Discogs API helper shared by the monthly job and the website's API.
// Needs DISCOGS_TOKEN (a free personal access token from discogs.com/settings/developers).
const BASE = 'https://api.discogs.com';
const UA = 'DoctorFoundsound/1.0 +https://github.com/tcyoder';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function discogs(path, { token = process.env.DISCOGS_TOKEN, retries = 3 } = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'User-Agent': UA, ...(token ? { Authorization: `Discogs token=${token}` } : {}) },
  });
  if (res.status === 429 && retries > 0) { await sleep(61000); return discogs(path, { token, retries: retries - 1 }); }
  if (!res.ok) { const e = new Error(`Discogs ${res.status} on ${path}`); e.status = res.status; throw e; }
  const remaining = Number(res.headers.get('x-discogs-ratelimit-remaining'));
  return { json: await res.json(), remaining };
}

const COND = {
  'Mint (M)': 'Mint (M)', 'Near Mint (NM or M-)': 'Near Mint (NM or M-)', 'Very Good Plus (VG+)': 'Very Good Plus (VG+)',
  'Very Good (VG)': 'Very Good (VG)', 'Good Plus (G+)': 'Good Plus (G+)', 'Good (G)': 'Good (G)', 'Fair (F)': 'Fair (F)', 'Poor (P)': 'Poor (P)',
};

// Pulls the facts we keep for a release.
export function releaseFacts(r) {
  const img = (r.images || []).find((i) => i.type === 'primary') || (r.images || [])[0];
  return {
    cover: img?.uri || null,
    thumb: img?.uri150 || null,
    genres: r.genres || [],
    styles: r.styles || [],
    country: r.country || null,
    masterId: r.master_id || null,
    formatDetail: (r.formats || []).map((f) => [f.qty > 1 ? `${f.qty}×` : '', f.name, ...(f.descriptions || []), f.text].filter(Boolean).join(' ')).join(' + '),
    barcode: (r.identifiers || []).find((i) => i.type === 'Barcode')?.value || null,
    tracklist: (r.tracklist || []).filter((t) => t.type_ === 'track').map((t) => ({ p: t.position, t: t.title, d: t.duration })),
    have: r.community?.have ?? null,
    want: r.community?.want ?? null,
    lowest: r.lowest_price ?? null,
    forSale: r.num_for_sale ?? 0,
    discogsUrl: r.uri || `https://www.discogs.com/release/${r.id}`,
  };
}

// Market value: Discogs' suggested price for your copy's condition (VG+ if unknown),
// falling back to the lowest current listing.
export async function priceFor(releaseId, condition, lowest) {
  try {
    const { json } = await discogs(`/marketplace/price_suggestions/${releaseId}`);
    const key = COND[condition] || 'Very Good Plus (VG+)';
    const s = json[key];
    if (s?.value) return { value: Math.round(s.value * 100) / 100, currency: s.currency, basis: `Suggested · ${key.match(/\((.+)\)/)[1]}`, updated: new Date().toISOString().slice(0, 10) };
  } catch (e) { /* price suggestions need seller settings filled in on Discogs; fall back */ }
  if (lowest) return { value: lowest, currency: 'USD', basis: 'Lowest listed', updated: new Date().toISOString().slice(0, 10) };
  return null;
}

export { sleep };

// ---- Building a new record from a Discogs release ----
const cleanName = (s) => String(s || '').replace(/\s\(\d+\)/g, '').trim();
export const sortKey = (s) => s.toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9 ]/g, '').trim();

export function artistOf(release) {
  const a = release.artists || [];
  if (!a.length) return cleanName(release.artists_sort) || 'Unknown Artist';
  return a.map((x, i) => cleanName(x.anv || x.name) + (i < a.length - 1 ? (x.join && x.join !== ',' ? ` ${x.join} ` : ', ') : '')).join('').replace(/\s+/g, ' ').trim();
}

// Mirrors Discogs' short format text, e.g. "2xLP, Album, RE, 180".
const ABBR = { Reissue: 'RE', Repress: 'RP', Remastered: 'RM', Compilation: 'Comp', Limited: 'Ltd', 'Limited Edition': 'Ltd', Stereo: null, '33 ⅓ RPM': null, '45 RPM': null, '78 RPM': null, Numbered: 'Num', Promo: 'Promo', 'Record Store Day': 'RSD', 'Picture Disc': 'Pic', Gatefold: 'Gat' };
export function shortFormat(release) {
  return (release.formats || []).map((f) => {
    const d = (f.descriptions || []).map((x) => (x in ABBR ? ABBR[x] : x)).filter(Boolean);
    const size = d.findIndex((x) => /^(LP|\d+")$/.test(x));
    let head = size >= 0 ? d.splice(size, 1)[0] : f.name === 'Vinyl' ? 'LP' : f.name;
    if (f.qty > 1) head = `${f.qty}x${head}`;
    if (f.name === 'Box Set') head = 'Box';
    return [head, ...d, f.text].filter(Boolean).join(', ');
  }).join(' + ');
}

export function newRecord(release, extra = {}) {
  const artist = artistOf(release);
  const labels = [...new Set((release.labels || []).map((l) => cleanName(l.name)))];
  const { lowest, forSale, ...facts } = releaseFacts(release);
  return {
    releaseId: release.id,
    artist,
    artistSort: sortKey(artist),
    title: release.title,
    label: labels.join(', '),
    catno: (release.labels || [])[0]?.catno || '',
    format: shortFormat(release),
    year: release.year || null,
    ...facts,
    forSale,
    matrix: (release.identifiers || []).filter((i) => /matrix|runout/i.test(i.type)).map((i) => [i.value, i.description].filter(Boolean).join(' · ')).slice(0, 6),
    enriched: true,
    ...extra,
    _lowest: lowest,
  };
}
