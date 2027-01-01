// Doctor Foundsound — the Vinyl Boy Labs record archive.
const SECTION_ORDER = ['Standard', 'Christmas', 'Soundtracks', 'Disney', 'Box Sets', '45s', 'Loose Records'];
const SORTS = { shelf: 'Shelf order', title: 'Title', year: 'Year', added: 'Recently added', value: 'Value' };
const COLORS = ['#7a3b2e', '#2f4b5a', '#5b4a2a', '#3d5a3a', '#6a2f4a', '#2e3c66', '#80562a', '#4b3a63', '#2f5f5c', '#8a3f22', '#555a2a', '#44403c'];

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v, digits = 0) => (v == null ? '—' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits, minimumFractionDigits: digits }));
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const state = {
  lists: [],
  records: [], wishlist: [], stats: {},
  section: store.get('section', 'All'), q: '', sort: store.get('sort', 'shelf'), view: store.get('view', 'grid'),
  tab: null,
};

// ---------- Data ----------
async function load() {
  const get = async (url, fallback) => { try { const r = await fetch(url, { cache: 'no-cache' }); return r.ok ? r.json() : fallback; } catch { return fallback; } };
  // Fresh from the repo through the site's API; falls back to the deployed files.
  const live = await get('api/data', null);
  if (live?.collection?.records) {
    state.records = live.collection.records;
    state.wishlist = live.wishlist?.items || [];
    state.stats = live.stats || {};
    state.lists = live.lists?.lists || [];
    state.editor = live.editor;
    state.canSave = live.canSave;
  } else {
    const [col, wish, stats, lists] = await Promise.all([get('data/collection.json', { records: [] }), get('data/wishlist.json', { items: [] }), get('data/stats.json', {}), get('data/lists.json', { lists: [] })]);
    state.lists = lists.lists || [];
    state.records = col.records;
    state.wishlist = wish.items;
    state.stats = stats;
    state.offline = true;
  }
  reindex();
}
function reindex() {
  const counts = {};
  for (const r of state.records) counts[r.releaseId] = (counts[r.releaseId] || 0) + 1;
  for (const r of state.records) r.copies = counts[r.releaseId];
  for (const w of state.wishlist) w.wish = true;
  state.byId = new Map([...state.records, ...state.wishlist].map((r) => [r.id, r]));
  state.owned = new Set(state.records.map((r) => r.releaseId));
  state.ownedMasters = new Set(state.records.map((r) => r.masterId).filter(Boolean));
  state.wanted = new Set(state.wishlist.map((r) => r.releaseId));
}

const sections = () => {
  const present = new Set(state.records.map((r) => r.section));
  return [...SECTION_ORDER.filter((s) => present.has(s)), ...[...present].filter((s) => !SECTION_ORDER.includes(s)).sort()];
};

function todaysPick(date = new Date()) {
  const key = date.toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
  const list = [...state.records].sort((a, b) => a.id.localeCompare(b.id));
  return list.length ? list[hash(key) % list.length] : null;
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = state.records.filter((r) => state.section === 'All' || r.section === state.section);
  if (q) {
    const words = q.split(/\s+/);
    list = list.filter((r) => {
      const hay = [r.artist, r.title, r.label, r.catno, r.year, r.barcode, r.format, r.section, ...(r.genres || []), ...(r.styles || [])].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }
  const by = {
    shelf: (a, b) => a.artistSort.localeCompare(b.artistSort) || (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title),
    title: (a, b) => a.title.replace(/^(the|a)\s/i, '').localeCompare(b.title.replace(/^(the|a)\s/i, '')),
    year: (a, b) => (a.year || 9999) - (b.year || 9999) || a.artistSort.localeCompare(b.artistSort),
    added: (a, b) => b.dateAdded.localeCompare(a.dateAdded),
    value: (a, b) => (b.price?.value || 0) - (a.price?.value || 0),
  }[state.sort];
  return list.sort(by);
}

// ---------- Pieces ----------
function cover(r, { badge = true } = {}) {
  const src = r.customCover || r.cover;
  const b = badge && r.section === 'Box Sets' ? '<span class="badge">BOX</span>' : badge && r.section === '45s' ? '<span class="badge">45</span>' : '';
  if (src) return `<div class="cover">${b}<img src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.replaceWith(window.__ph(this.parentNode.dataset.id))"></div>`.replace('class="cover"', `class="cover" data-id="${esc(r.id)}"`);
  return placeholder(r, b);
}
const sleeve = (artist, title) => `background:linear-gradient(160deg, rgba(255,255,255,.10), rgba(0,0,0,.38)), ${COLORS[hash(artist + title) % COLORS.length]}`;
function placeholder(r, b = '') {
  return `<div class="cover ph" style="${sleeve(r.artist, r.title)}">${b}<div class="pt">${esc(r.title)}</div><div class="pa">${esc(r.artist)}</div></div>`;
}
window.__ph = (id) => { const t = document.createElement('div'); t.innerHTML = placeholder(state.byId.get(id)); return t.firstChild; };

const fmtShort = (r) => (r.format.split(',')[0] || '').replace(/(\d)x/, '$1×').replace('"', '″');
const totalValue = (list) => list.reduce((s, r) => s + (r.price?.value || 0), 0);

// ---------- Shelf ----------
function renderShelf() {
  const pick = todaysPick();
  const priced = state.records.some((r) => r.price);
  $('#view').innerHTML = `
    <header class="top">
      ${labButton()}
      <div class="labs">VINYL BOY LABS</div>
      <h1>Doctor Foundsound</h1>
      <div class="sub"><b>${state.records.length}</b> specimens catalogued${priced ? ` · about <b>${money(totalValue(state.records))}</b>` : ''}</div>
    </header>
    ${pick ? `<button class="today" data-open="${esc(pick.id)}">
      <div class="art"><div class="disc"></div>${cover(pick, { badge: false })}</div>
      <div class="meta"><div class="eyebrow">Today's experiment</div><div class="t">${esc(pick.title)}</div><div class="a">${esc(pick.artist)}${pick.year ? ` · ${pick.year}` : ''}</div></div>
    </button>` : ''}
    <div class="controls" id="controls">
      <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="q" type="search" placeholder="Artist, album, label, catalog #" value="${esc(state.q)}" autocomplete="off" autocorrect="off" spellcheck="false">
        <button class="clear" id="clear" ${state.q ? '' : 'hidden'} aria-label="Clear">×</button></label>
      <div class="chips" id="chips"></div>
      <div class="bar">
        <span id="count" class="rows"></span>
        <span style="display:flex;gap:12px;align-items:center">
          <select id="sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === state.sort ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <span class="view-toggle">
            <button data-view="grid" class="${state.view === 'grid' ? 'on' : ''}" aria-label="Grid"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg></button>
            <button data-view="list" class="${state.view === 'list' ? 'on' : ''}" aria-label="List"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
          </span>
        </span>
      </div>
    </div>
    <div id="results"></div>
    ${fab('collection')}`;

  const q = $('#q');
  q.addEventListener('input', () => { state.q = q.value; $('#clear').hidden = !q.value; updateResults(); });
  $('#clear').addEventListener('click', (e) => { e.preventDefault(); state.q = ''; q.value = ''; $('#clear').hidden = true; updateResults(); q.focus(); });
  $('#sort').addEventListener('change', (e) => { state.sort = e.target.value; store.set('sort', state.sort); updateResults(); });
  $('#controls').addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v) { state.view = v.dataset.view; store.set('view', state.view); document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b === v)); updateResults(); }
    const c = e.target.closest('[data-section]');
    if (c) { state.section = c.dataset.section; store.set('section', state.section); updateResults(); c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); window.scrollTo({ top: Math.min(window.scrollY, $('#controls').offsetTop - 0), behavior: 'smooth' }); }
  });
  const ctl = $('#controls');
  new IntersectionObserver(([e]) => ctl.classList.toggle('stuck', e.intersectionRatio < 1), { rootMargin: `-1px 0px 0px 0px`, threshold: [1] }).observe(ctl);
  updateResults();
}

function updateResults() {
  const counts = { All: state.records.length };
  for (const r of state.records) counts[r.section] = (counts[r.section] || 0) + 1;
  $('#chips').innerHTML = ['All', ...sections()].map((s) => `<button class="chip ${s === state.section ? 'on' : ''}" data-section="${esc(s)}">${esc(s)}<span class="n">${counts[s] || 0}</span></button>`).join('');

  const list = filtered();
  $('#count').textContent = `(${list.length} ${list.length === 1 ? 'row' : 'rows'} affected)`;
  const el = $('#results');
  if (!list.length) { el.innerHTML = `<div class="empty"><h3>(0 rows affected)</h3><div class="quote">“BOYS — no such specimen exists in the archive. Try another search or section.”<br>-DOCTOR FOUNDSOUND</div></div>`; return; }

  const groups = [];
  if (state.sort === 'shelf' && !state.q) {
    for (const r of list) {
      const L = /[a-z]/.test(r.artistSort[0]) ? r.artistSort[0].toUpperCase() : '#';
      if (!groups.length || groups.at(-1).label !== L) groups.push({ label: L, items: [] });
      groups.at(-1).items.push(r);
    }
  } else groups.push({ label: null, items: list });

  el.innerHTML = groups.map((g) => `${g.label ? `<div class="letter">${g.label}</div>` : '<div style="height:12px"></div>'}${state.view === 'grid'
    ? `<div class="grid">${g.items.map((r) => `<button class="card" data-open="${esc(r.id)}">${cover(r)}<div class="t">${esc(r.title)}</div><div class="a">${esc(r.artist)}</div></button>`).join('')}</div>`
    : `<div class="list">${g.items.map((r) => row(r)).join('')}</div>`}`).join('');
}

function row(r, right) {
  return `<button class="row" data-open="${esc(r.id)}">${cover(r, { badge: false })}<div class="mid"><div class="t">${esc(r.title)}</div><div class="a">${esc(r.artist)}</div></div>
    <div class="r">${right ?? `<b>${r.year || '—'}</b>${esc(fmtShort(r))}`}</div></button>`;
}

// ---------- Record detail ----------
function renderRecord(r) {
  const facts = [
    ['Section', r.wish ? 'Wish list' : r.section],
    ['Label', r.label],
    ['Catalog #', r.catno],
    ['Released', r.year || 'Unknown'],
    ['Country', r.country],
    ['Format', r.formatDetail || r.format],
    ['Genre', [...(r.genres || []), ...(r.styles || [])].join(', ')],
    ['Barcode', r.barcode],
    ['Matrix / runout', (r.matrix || []).join('\n')],
    ['Your rating', r.rating ? '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating) : null],
    ['Media', r.mediaCondition],
    ['Sleeve', r.sleeveCondition],
    ['Added', new Date(r.dateAdded + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })],
    ['For sale', r.wish ? (r.forSale ? `${r.forSale} on Discogs${r.lowest != null ? ` from ${money(r.lowest, 2)}` : ''}` : 'None on Discogs right now') : null],
    ['Discogs owners', r.have != null ? `${r.have.toLocaleString()} have · ${r.want.toLocaleString()} want` : null],
  ].filter(([, v]) => v);

  $('#sheet-body').innerHTML = `
    <div class="grab"><span class="handle"></span><button class="icon-btn" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button><span></span></div>
    <div class="hero"><div class="stage"><div class="disc"></div>${cover(r, { badge: false })}</div></div>
    <div class="titleblock">
      <h2>${esc(r.title)}</h2>
      <div class="a">${esc(r.artist)}</div>
      <div class="pills">
        <span class="pill">${esc(fmtShort(r))}</span>${r.year ? `<span class="pill">${r.year}</span>` : ''}<span class="pill">${esc(r.wish ? 'Wish list' : r.section)}</span>
        ${r.copies > 1 && !r.wish ? `<span class="pill">${r.copies} copies</span>` : ''}${r.wish && r.anyPressing ? '<span class="pill">Any pressing</span>' : ''}${r.wish && (state.owned.has(r.releaseId) || (r.masterId && state.ownedMasters.has(r.masterId))) ? '<span class="pill warn">You own a copy</span>' : ''}
      </div>
    </div>
    <div class="value">
      <div><div class="lbl">Market value</div><div class="big">${money(r.price?.value, 2)}</div></div>
      <div class="right">${r.price ? `${esc(r.price.basis)}<br>as of ${esc(r.price.updated)}` : 'Awaiting the first<br>Discogs transmission'}</div>
    </div>
    <div class="section-h">Specimen data</div>
    <div class="facts">${facts.map(([k, v]) => `<div class="f"><span>${k}</span><span>${esc(v)}</span></div>`).join('')}</div>
    ${r.tracklist?.length ? `<div class="section-h">Tracklist</div><div class="tracks">${r.tracklist.map((t) => `<div class="tr"><span class="p">${esc(t.p)}</span><span>${esc(t.t)}</span><span class="d">${esc(t.d || '')}</span></div>`).join('')}</div>` : ''}
    ${r.notes ? `<div class="section-h">Notes</div><div class="notes">${esc(r.notes)}</div>` : ''}
    ${listsFor(r.id).length ? `<div class="section-h">On your lists</div><div class="pills" style="justify-content:flex-start;padding:0 18px">${listsFor(r.id).map((l) => `<a class="pill link-pill" href="#/list/${esc(l.id)}">${esc(l.name)}${l.ranked ? ` · #${l.items.filter((x) => state.byId.has(x)).indexOf(r.id) + 1}` : ''}</a>`).join('')}</div>` : ''}
    <div class="linkrow">
      ${state.editor ? `<button class="btn primary" data-edit="${esc(r.id)}">${r.wish ? 'Got it / Edit' : 'Edit'}</button><button class="btn" data-addtolist="${esc(r.id)}">Add to list</button>` : ''}
      <a class="btn" href="${esc(r.wish ? (r.anyPressing && r.masterId ? `https://www.discogs.com/sell/list?master_id=${r.masterId}&format=Vinyl` : `https://www.discogs.com/sell/release/${r.releaseId}`) : r.discogsUrl || `https://www.discogs.com/release/${r.releaseId}`)}" target="_blank" rel="noopener">${r.wish ? 'Shop on Discogs' : 'View on Discogs'}</a>
    </div>`;
}

// ---------- Wish list ----------
function renderWishlist() {
  const items = [...state.wishlist].sort((a, b) => (b.dateAdded || '').localeCompare(a.dateAdded || ''));
  const cost = items.reduce((t, r) => t + (r.lowest ?? r.price?.value ?? 0), 0);
  const right = (r) => r.lowest != null ? `<b>${money(r.lowest)}</b>${r.forSale ? `${r.forSale} for sale` : ''}` : r.forSale === 0 ? '<b>—</b>None for sale' : r.price ? `<b>${money(r.price.value)}</b>est.` : '';
  $('#view').innerHTML = `<header class="top">${labButton()}<div class="labs">VINYL BOY LABS</div><h1>Wish List</h1>
      <div class="sub"><b>${items.length}</b> specimens wanted${cost ? ` · about <b>${money(cost)}</b> to complete the experiment` : ''}</div></header>
    ${state.editor ? `<button class="sharecard" data-shortcut><span class="eyebrow">Quick add</span><span>Send albums here from Safari, Apple Music or Spotify with the Share button</span><span class="chev">›</span></button>` : ''}
    ${items.length ? `<div class="list">${items.map((r) => row(r, right(r))).join('')}</div>`
      : `<div class="empty"><h3>No specimens requested</h3><div class="quote">“BOYS — the experiment needs MORE RECORDS. Tap + to request one.”<br>-DOCTOR FOUNDSOUND</div></div>`}
    ${fab('wishlist')}`;
}

// ---------- Stats ----------
function bars(entries, fmt = (n) => n) {
  const max = Math.max(...entries.map(([, n]) => n), 1);
  return `<div class="bars">${entries.map(([k, n]) => `<div class="brow"><span class="lab">${esc(k)}</span><span class="track"><span class="fill" style="display:block;width:${(n / max) * 100}%"></span></span><span class="num">${fmt(n)}</span></div>`).join('')}</div>`;
}
function renderStats() {
  const R = state.records;
  const count = (fn) => { const m = {}; for (const r of R) { const k = fn(r); if (k) m[k] = (m[k] || 0) + 1; } return Object.entries(m); };
  const bySection = sections().map((s) => [s, R.filter((r) => r.section === s).length]);
  const byDecade = count((r) => r.year && `${Math.floor(r.year / 10) * 10}s`).sort();
  const artists = count((r) => (r.artist === 'Various' || r.artist.startsWith('Unknown') ? null : r.artist)).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const labels = count((r) => r.label.split(', ')[0]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const priced = R.filter((r) => r.price);
  const top = [...priced].sort((a, b) => b.price.value - a.price.value).slice(0, 5);
  const dv = state.stats.discogsValue;
  const oldest = [...R].filter((r) => r.year).sort((a, b) => a.year - b.year)[0];
  const newest = [...R].sort((a, b) => b.dateAdded.localeCompare(a.dateAdded))[0];

  $('#view').innerHTML = `<header class="top"><div class="labs">VINYL BOY LABS</div><h1>Lab Results</h1><div class="sub rows">${priced.length ? `Completion time: ${esc(priced[0].price.updated)}` : 'Prices pending the first Discogs transmission'}</div></header>
    <div class="kpis">
      <div class="kpi"><div class="v">${R.length}</div><div class="l">Specimens</div></div>
      <div class="kpi"><div class="v">${priced.length ? money(totalValue(R)) : '—'}</div><div class="l">Est. value${priced.length && priced.length < R.length ? ` (${priced.length} priced)` : ''}</div></div>
      ${dv ? `<div class="kpi wide"><div><div class="v">${money(dv.median)}</div><div class="l">Discogs median value</div></div><div class="l" style="color:var(--muted);text-align:right">${money(dv.min)} low<br>${money(dv.max)} high</div></div>` : ''}
      <div class="kpi"><div class="v">${new Set(R.map((r) => r.artist)).size}</div><div class="l">Artists</div></div>
      <div class="kpi"><div class="v">${oldest?.year ?? '—'}</div><div class="l">Oldest · ${esc(oldest?.title ?? '')}</div></div>
    </div>
    <div class="section-h">By section</div>${bars(bySection)}
    <div class="section-h">By decade</div>${bars(byDecade)}
    <div class="section-h">Most collected artists</div>${bars(artists)}
    <div class="section-h">Top labels</div>${bars(labels)}
    ${top.length ? `<div class="section-h">Most valuable</div><div class="list top5">${top.map((r) => row(r, `<b>${money(r.price.value)}</b>`)).join('')}</div>` : ''}
    ${newest ? `<div class="section-h">Latest addition</div><div class="list">${row(newest, `<b>${esc(newest.dateAdded)}</b>`)}</div>` : ''}
    <div style="height:20px"></div>`;
}

// ---------- Sheet + routing ----------
const sheet = $('#sheet');
function openSheet(id) {
  const r = state.byId.get(id);
  if (!r) return closeSheet();
  renderRecord(r);
  showSheet();
}
function showSheet() {
  const was = sheet.classList.contains('open');
  sheet.hidden = false;
  $('#sheet-body').scrollTop = 0;
  document.body.style.overflow = 'hidden';
  if (!was) requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));
}
function closeSheet() {
  if (sheet.hidden) return;
  sheet.classList.remove('open');
  document.body.style.overflow = '';
  setTimeout(() => { if (!sheet.classList.contains('open')) sheet.hidden = true; }, 320);
}
sheet.addEventListener('click', (e) => {
  if (!e.target.closest('[data-close]')) return;
  if (!/^#\/(r\/|add|lab)/.test(location.hash)) return closeSheet();
  if (state.openedInApp) { state.openedInApp = false; history.back(); } else location.replace(tabHash());
});

// Swipe the sheet down to close.
(() => {
  const body = $('#sheet-body'); let y0 = null, dy = 0;
  body.addEventListener('touchstart', (e) => { y0 = body.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  body.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 0) { body.style.transition = 'none'; body.style.transform = `translateY(${dy}px)`; } }, { passive: true });
  body.addEventListener('touchend', () => { body.style.transition = ''; body.style.transform = ''; if (dy > 110) $('[data-close]', body).click(); y0 = null; });
})();

document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]');
  if (o) { e.preventDefault(); state.openedInApp = true; location.hash = `#/r/${o.dataset.open}`; }
});

const rerenderTab = () => { const t = state.tab; state.tab = null; showTab(t); };
const tabHash = () => (state.tab?.startsWith('list:') ? `#/list/${state.tab.slice(5)}` : { shelf: '#/', wishlist: '#/wishlist', stats: '#/stats', lists: '#/lists', listening: '#/listening' }[state.tab || 'shelf']);
function route() {
  const h = location.hash || '#/';
  if (h.startsWith('#/r/')) {
    if (!state.tab) showTab('shelf');
    return openSheet(decodeURIComponent(h.slice(4)));
  }
  if (h.startsWith('#/add') || h === '#/lab') {
    if (!state.tab) showTab(new URLSearchParams(h.split('?')[1]).get('to') === 'wishlist' ? 'wishlist' : 'shelf');
    if (h === '#/lab' || !state.editor) return openLab();
    return openAdd(new URLSearchParams(h.split('?')[1] || ''));
  }
  closeSheet();
  if (h.startsWith('#/list/')) return showTab('list:' + decodeURIComponent(h.slice(7)));
  showTab(h === '#/wishlist' ? 'wishlist' : h === '#/stats' ? 'stats' : h === '#/lists' ? 'lists' : h === '#/listening' ? 'listening' : 'shelf');
}
function showTab(tab) {
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab.split(':')[0].replace(/^list$/, 'lists')));
  if (state.tab === tab) return;
  const prev = state.tab;
  state.tab = tab;
  if (tab.startsWith('list:')) renderListPage(tab.slice(5));
  else ({ shelf: renderShelf, wishlist: renderWishlist, stats: renderStats, lists: renderLists, listening: renderListening })[tab]();
  if (prev) window.scrollTo(0, 0);
}

import { labButton, fab, openLab, openAdd, toast, setup } from './add.js';
import { renderLists, renderListPage, listsFor, setupLists } from './lists.js';
import { renderListening, setupListening } from './listening.js';
setup({ state, $, esc, money, cover, placeholder, sections, showSheet, closeSheet, reindex, rerenderTab, openSheet, tabHash, SECTION_ORDER });
setupLists({ state, $, esc, cover, labButton, toast, showSheet, closeSheet, rerenderTab, openSheet });
setupListening({ state, $, esc, labButton, sleeve });

await load();
addEventListener('hashchange', route);
route();
