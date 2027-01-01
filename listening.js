// Listening: what gets played on Apple Music, scrobbled to Last.fm, from January 1, 2027.
let C; // shared helpers from app.js
export function setupListening(ctx) { C = ctx; }

const START = '2027-01';
const TZ = 'America/Detroit';
const RANGES = { week: '7 days', month: '30 days', all: 'Since Jan 1' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BLOCKS = ['12a', '3a', '6a', '9a', '12p', '3p', '6p', '9p'];
const BLOCK_NAMES = ['midnight to 3 AM', '3 to 6 AM', '6 to 9 AM', '9 AM to noon', 'noon to 3 PM', '3 to 6 PM', '6 to 9 PM', '9 PM to midnight'];
const L = { range: 'all', months: new Map(), now: null, loadedAt: 0, loading: false, error: '', setup: false };

// ---------- Dates (always Detroit time) ----------
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
const dayOf = (uts) => dayFmt.format(uts * 1000);
const today = () => dayFmt.format(new Date());
const shift = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (day) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
const nice = (day, o = { month: 'short', day: 'numeric' }) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const num = (n) => n.toLocaleString('en-US');
const plays = (n) => `${num(n)} ${n === 1 ? 'play' : 'plays'}`;
function ago(uts) {
  const m = Math.round((Date.now() / 1000 - uts) / 60);
  return m < 1 ? 'now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : nice(dayOf(uts));
}

// ---------- Data ----------
function monthsSoFar() {
  const out = [], end = today().slice(0, 7);
  for (let m = START; m <= end;) {
    out.push(m);
    const [y, n] = m.split('-').map(Number);
    m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`;
  }
  return out;
}
async function load() {
  if (L.loading) return;
  L.loading = true; L.error = '';
  const all = monthsSoFar(), current = all.at(-1);
  // Last month is re-read too: missed plays can arrive a few days late.
  const want = all.filter((m) => !L.months.has(m) || m >= (all.at(-2) || current));
  await Promise.all(want.map(async (m) => {
    try {
      const res = await fetch(`api/listening?month=${m}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { if (body.setup) L.setup = true; throw new Error(body.error || `Request failed (${res.status})`); }
      L.setup = false;
      L.months.set(m, body.plays);
      if (m === current) L.now = body.now;
    } catch (e) { L.error = e.message; }
  }));
  L.loading = false; L.loadedAt = Date.now();
}

// ---------- Counting ----------
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const songKey = (p) => `${plain(p[1])}|${plain(p[2])}`;
// "Abbey Road (Remastered)" and "Abbey Road" count as one album.
const albumName = (s) => s.replace(/\s+-\s+(single|ep)$/i, '').replace(/\s*[([][^)\]]*(remaster|deluxe|edition|version|expanded|anniversary|mono|stereo|mix|bonus)[^)\]]*[)\]]/gi, '').trim();
const match = (s) => plain(s).replace(/&/g, ' and ').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/^\s*the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const leadArtist = (s) => s.split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0];
const albumKey = (p) => `${match(leadArtist(p[1]))}|${match(albumName(p[3])) || plain(p[3])}`;

function tally(list, key, make) {
  const m = new Map();
  for (const p of list) {
    const k = key(p); if (!k) continue;
    const e = m.get(k);
    if (e) { e.n++; e.art ||= p[4]; } else m.set(k, { k, n: 1, art: p[4], ...make(p) });
  }
  return [...m.values()].sort((a, b) => b.n - a.n); // ties keep the most recent first
}
function shelfIndex(records) {
  const m = new Map();
  for (const r of records) {
    const t = match(albumName(r.title)); if (!t) continue;
    for (const a of new Set([r.artist, r.artist.split(', ')[0]])) m.set(`${match(a)}|${t}`, r);
  }
  return m;
}
function streak(days) {
  let d = today(), n = 0;
  if (!days.has(d)) d = shift(d, -1); // today still counts as in progress
  while (days.has(d)) { n++; d = shift(d, -1); }
  return n;
}

function summarize() {
  const all = [...L.months.keys()].sort().reverse().flatMap((m) => L.months.get(m));
  const end = today(), first = `${START}-01`;
  const back = { week: shift(end, -6), month: shift(end, -29), all: first }[L.range];
  const start = back < first ? first : back;
  const day = new Map(); // one date lookup per play
  const dated = all.map((p) => [dayOf(p[0]), p]);
  for (const [d] of dated) day.set(d, (day.get(d) || 0) + 1);
  const list = dated.filter(([d]) => d >= start).map(([, p]) => p);

  const length = Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1;
  const columns = [];
  if (length <= 31) for (let d = start; d <= end; d = shift(d, 1)) columns.push({ n: day.get(d) || 0, label: nice(d), long: nice(d, { weekday: 'short', month: 'short', day: 'numeric' }) });
  else for (let w = shift(start, -weekday(start)); w <= end; w = shift(w, 7)) {
    let n = 0; for (let i = 0; i < 7; i++) { const d = shift(w, i); if (d >= start) n += day.get(d) || 0; }
    const from = w < start ? start : w;
    columns.push({ n, label: nice(from), long: `Week of ${nice(from)}` });
  }

  const clock = DAYS.map(() => BLOCKS.map(() => 0));
  for (const p of list) clock[weekday(dayOf(p[0]))][Math.floor(Number(hourFmt.format(p[0] * 1000)) / 3)]++;

  let fresh = null;
  if (start > first) {
    const before = new Set(dated.filter(([d]) => d < start).map(([, p]) => plain(leadArtist(p[1]))));
    fresh = tally(list.filter((p) => !before.has(plain(leadArtist(p[1])))), (p) => plain(leadArtist(p[1])), (p) => ({ name: leadArtist(p[1]) }));
  }
  return {
    all, list, length, columns, clock, fresh, weekly: length > 31,
    artists: tally(list, (p) => plain(leadArtist(p[1])), (p) => ({ name: leadArtist(p[1]) })),
    songs: tally(list, songKey, (p) => ({ name: p[2], artist: p[1], album: p[3] })),
    albums: tally(list, (p) => p[3] && albumKey(p), (p) => ({ name: albumName(p[3]) || p[3], artist: leadArtist(p[1]), single: /-\s+single$/i.test(p[3]) })),
    streak: streak(day),
  };
}

// ---------- Pieces ----------
const e = (s) => C.esc(s);
// No picture, or one that fails to load, gets the app's own paper sleeve.
const art = (x, badge = '') => `<div class="cover ph" style="${C.sleeve(x.artist, x.name)}"><div class="pt">${e(x.name)}</div><div class="pa">${e(x.artist || '')}</div>${x.art ? `<img src="${e(x.art)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${badge}</div>`;
const item = (x, sub, right, open) => `<${open ? `button data-open="${e(open)}"` : 'div'} class="row">${art(x)}<div class="mid"><div class="t">${e(x.name)}</div><div class="a">${e(sub)}</div></div><div class="r">${right}</div></${open ? 'button' : 'div'}>`;
const count = (n) => `<b>${num(n)}</b>${n === 1 ? 'play' : 'plays'}`;
const table = (head, rows) => `<details class="numbers"><summary>Show the numbers</summary><table><tr>${head.map((h) => `<th scope="col">${e(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${e(c)}</td>` : `<th scope="row">${e(c)}</th>`)).join('')}</tr>`).join('')}</table></details>`;

function niceMax(n) {
  const unit = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  return Math.max(4, [1, 2, 4, 6, 8, 10].map((k) => k * unit).find((k) => k >= n));
}
function timeline(S) {
  const top = niceMax(Math.max(...S.columns.map((c) => c.n)));
  const best = S.columns.reduce((a, b) => (b.n > a.n ? b : a));
  const said = `Most: ${best.long}, ${plays(best.n)}`;
  const mid = S.columns[Math.floor((S.columns.length - 1) / 2)];
  const ends = S.columns.length > 4 ? [S.columns[0], mid, S.columns.at(-1)] : S.columns;
  return `<div class="panel"><div class="readout" data-rest="${e(said)}" aria-live="polite">${e(said)}</div>
    <div class="plot"><div class="grid-y"><span>${num(top)}</span><span>${num(top / 2)}</span><span>0</span></div>
      <div class="cols">${S.columns.map((c) => `<button data-say="${e(`${c.long}: ${plays(c.n)}`)}" aria-label="${e(`${c.long}: ${plays(c.n)}`)}"><i style="height:${(c.n / top) * 100}%"></i></button>`).join('')}</div></div>
    <div class="axis${ends.length === S.columns.length ? ' each' : ''}">${ends.map((c) => `<span>${e(c.label)}</span>`).join('')}</div>
    ${table([S.weekly ? 'Week' : 'Day', 'Plays'], S.columns.map((c) => [c.long, num(c.n)]))}</div>`;
}
function clock(S) {
  const max = Math.max(...S.clock.flat(), 1);
  let peak = [0, 0];
  S.clock.forEach((r, d) => r.forEach((n, b) => { if (n > S.clock[peak[0]][peak[1]]) peak = [d, b]; }));
  const said = `Busiest: ${DAYS[peak[0]]}, ${BLOCK_NAMES[peak[1]]}`;
  return `<div class="panel"><div class="readout" data-rest="${e(said)}" aria-live="polite">${e(said)}</div>
    <div class="clock">${S.clock.map((r, d) => `<span>${DAYS[d]}</span>${r.map((n, b) => { const t = `${DAYS[d]}, ${BLOCK_NAMES[b]}: ${plays(n)}`; return `<button data-say="${e(t)}" aria-label="${e(t)}" style="--heat:${n ? Math.round(18 + (n / max) * 82) : 0}%"></button>`; }).join('')}`).join('')}
      <span></span>${BLOCKS.map((b) => `<span class="hr">${b}</span>`).join('')}</div>
    <div class="scale"><span>Fewer</span><i></i><span>More</span></div>
    <div class="hint">Times are approximate. Plays caught up later get an estimated time.</div>
    ${table(['', ...BLOCKS], S.clock.map((r, d) => [DAYS[d], ...r.map(num)]))}</div>`;
}

const head = (sub) => `<header class="top">${C.labButton()}<div class="labs">VINYL BOY LABS</div><h1>Listening</h1><div class="sub">${sub}</div></header>`;

function setupScreen() {
  return `${head('The antenna is not connected yet')}
    <div class="empty"><h3>Connect Last.fm</h3><div class="quote">“BOYS — I hear NOTHING. Attach the antenna.”<br>-DOCTOR FOUNDSOUND</div></div>
    <ol class="steps"><li>Get a free API key at <a href="https://www.last.fm/api/account/create" target="_blank" rel="noopener">last.fm/api/account/create</a>.</li>
      <li>In Vercel, open this project, then Settings, then Environment Variables.</li>
      <li>Add <code>LASTFM_API_KEY</code> (the key) and <code>LASTFM_USER</code> (your Last.fm username).</li><li>Redeploy.</li></ol>`;
}

function body() {
  const S = summarize();
  const owned = shelfIndex(C.state.records), wanted = shelfIndex(C.state.wishlist);
  const live = L.now ? `<div class="nowplaying">${art({ name: L.now[2], artist: L.now[1], art: L.now[4] })}<div class="mid"><div class="eyebrow">Now playing</div><div class="t">${e(L.now[2])}</div><div class="a">${e(L.now[1])}</div></div><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></div>` : '';
  const warn = L.error ? `<div class="notice" role="status">${e(L.error)} <button data-relisten>Try again</button></div>` : '';
  const top = `${head(S.all.length ? `<b>${num(S.all.length)}</b> ${S.all.length === 1 ? 'play' : 'plays'} since January 1, 2027` : 'Since January 1, 2027')}${warn}${live}
    <div class="chips" role="group" aria-label="Time range">${Object.entries(RANGES).map(([k, v]) => `<button class="chip ${L.range === k ? 'on' : ''}" aria-pressed="${L.range === k}" data-range="${k}">${v}</button>`).join('')}</div>`;
  if (!S.list.length) return `${top}<div class="empty"><h3>${L.error ? 'Nothing to show' : 'No plays yet'}</h3><div class="quote">“BOYS — put something ON.”<br>-DOCTOR FOUNDSOUND</div></div>`;

  // Albums played a lot that are on neither the shelf nor the wish list.
  const hunt = S.albums.filter((a) => a.n >= 5 && !a.single && !owned.has(a.k) && !wanted.has(a.k)).slice(0, 5);
  const shelfPlays = S.albums.filter((a) => owned.has(a.k)).reduce((t, a) => t + a.n, 0);
  const most = S.artists.slice(0, 8), peak = most[0].n;
  return `${top}
    <div class="kpis">
      <div class="kpi"><div class="v">${num(S.list.length)}</div><div class="l">Plays · ${num(Math.round(S.list.length / S.length))} a day</div></div>
      <div class="kpi"><div class="v">${num(S.artists.length)}</div><div class="l">${S.artists.length === 1 ? 'Artist' : 'Artists'}</div></div>
      <div class="kpi"><div class="v">${num(S.songs.length)}</div><div class="l">Different songs</div></div>
      <div class="kpi"><div class="v">${num(S.streak)}</div><div class="l">${S.streak === 1 ? 'Day' : 'Days'} in a row</div></div>
    </div>
    <div class="section-h">Plays per ${S.weekly ? 'week' : 'day'}</div>${timeline(S)}
    <div class="section-h">Top artists</div><div class="bars">${most.map((a) => `<div class="brow"><span class="lab">${e(a.name)}</span><span class="track"><span class="fill" style="display:block;width:${(a.n / peak) * 100}%"></span></span><span class="num">${num(a.n)}</span></div>`).join('')}</div>
    ${S.albums.length ? `<div class="section-h">Top albums</div><div class="grid">${S.albums.slice(0, 9).map((a) => { const r = owned.get(a.k); return `<${r ? `button data-open="${e(r.id)}"` : 'div'} class="card">${art(a, r ? '<span class="badge">On shelf</span>' : '')}<div class="t">${e(a.name)}</div><div class="a">${e(a.artist)}</div><div class="a">${plays(a.n)}</div></${r ? 'button' : 'div'}>`; }).join('')}</div>` : ''}
    <div class="section-h">Top songs</div><div class="list">${S.songs.slice(0, 10).map((s) => item(s, s.artist, count(s.n))).join('')}</div>
    <div class="section-h">When you listen</div>${clock(S)}
    ${S.fresh?.length ? `<div class="section-h">New this ${L.range === 'week' ? 'week' : 'month'}</div><div class="list">${S.fresh.slice(0, 5).map((a) => item(a, 'First 2027 play', count(a.n))).join('')}</div>` : ''}
    <div class="section-h">Streamed, not on the shelf</div>
    ${hunt.length ? `<div class="list">${hunt.map((a) => item(a, a.artist, C.state.editor ? `<a class="want" href="#/add?to=wishlist&q=${encodeURIComponent(`${a.artist} ${a.name}`)}" data-want aria-label="Find ${e(a.name)} for the wish list">+ Wish list</a>` : count(a.n))).join('')}</div>` : '<p class="hint out">Albums you don’t own show up here after five plays.</p>'}
    ${shelfPlays ? `<p class="hint out">${Math.round((shelfPlays / S.list.length) * 100)}% of these plays came from albums you own on vinyl.</p>` : ''}
    <div class="section-h">Latest plays</div><div class="list">${S.all.slice(0, 12).map((p) => item({ name: p[2], artist: p[1], art: p[4] }, p[1], ago(p[0]))).join('')}</div>
    <p class="hint out">Play data from <a href="https://www.last.fm" target="_blank" rel="noopener">Last.fm</a>.</p>`;
}

const showing = () => C.state.tab === 'listening';
function paint() {
  if (!showing()) return;
  C.$('#view').innerHTML = `<div class="listening">${L.setup ? setupScreen() : L.loadedAt ? body() : `${head('Tuning in…')}`}</div>`;
}
export async function renderListening() {
  paint();
  if (Date.now() - L.loadedAt > 60e3) { await load(); paint(); }
}

// ---------- Taps ----------
document.addEventListener('click', async (ev) => {
  if (!showing()) return;
  const range = ev.target.closest('[data-range]');
  if (range) { L.range = range.dataset.range; return paint(); }
  if (ev.target.closest('[data-want]')) C.state.openedInApp = true;
  if (ev.target.closest('[data-relisten]')) { await load(); paint(); }
});
const say = (ev) => {
  const el = ev.target.closest?.('.listening [data-say]'); if (!el) return;
  const panel = el.closest('.panel');
  panel.querySelector('.picked')?.classList.remove('picked');
  el.classList.add('picked');
  panel.querySelector('.readout').textContent = el.dataset.say;
};
for (const type of ['click', 'focusin', 'pointerover']) document.addEventListener(type, say);
document.addEventListener('visibilitychange', () => { if (!document.hidden && showing()) renderListening(); });
