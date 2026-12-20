// Adding specimens: search Discogs by words, barcode or a photo, pick the exact
// pressing, then save it to the collection or the wish list.
let C; // shared helpers from app.js
export function setup(ctx) { C = ctx; }

const GRADES = ['Mint (M)', 'Near Mint (NM or M-)', 'Very Good Plus (VG+)', 'Very Good (VG)', 'Good Plus (G+)', 'Good (G)', 'Fair (F)', 'Poor (P)'];
const LIBS = {
  barcode: 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.5/dist/es/ponyfill.js/+esm',
  ocr: 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js',
};
const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  open: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>',
};
const noImg = (u) => !u || /spacer\.gif/.test(u);

async function api(url, opts = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}
const discogs = (path) => api(`api/discogs?path=${encodeURIComponent(path)}`);

// ---------- Small shared pieces ----------
export function labButton() {
  if (C.state.offline) return '';
  return `<button class="labbtn ${C.state.editor ? 'on' : ''}" data-lab aria-label="Lab access">${C.state.editor ? ICON.open : ICON.lock}</button>`;
}
export function fab(list) {
  if (C.state.offline) return '';
  return `<button class="fab" data-add="${list}" aria-label="Add a record">${ICON.plus}</button>`;
}
export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}

document.addEventListener('click', (e) => {
  const lab = e.target.closest('[data-lab]');
  if (lab) { C.state.openedInApp = true; location.hash = '#/lab'; return; }
  const add = e.target.closest('[data-add]');
  if (add) { C.state.openedInApp = true; location.hash = `#/add?to=${add.dataset.add}`; }
});

const body = () => C.$('#sheet-body');
const grab = (back) => `<div class="grab"><span class="handle"></span>
  ${back ? `<button class="icon-btn" data-back aria-label="Back">${ICON.back}</button>` : `<button class="icon-btn" data-close aria-label="Close">${ICON.close}</button>`}
  ${back ? `<button class="icon-btn" data-close aria-label="Close">${ICON.close}</button>` : '<span></span>'}</div>`;

// ---------- Lab access ----------
export function openLab() {
  const s = C.state;
  const after = location.hash.startsWith('#/add') ? location.hash : null;
  let inner;
  if (!s.canSave) {
    inner = `<h2>The lab is not wired yet</h2>
      <div class="quote">“BOYS — my equipment requires THREE power cells before specimens can be added.”<br>-DOCTOR FOUNDSOUND</div>
      <p class="muted">In Vercel, open this project's Settings → Environment Variables and add <b>DISCOGS_TOKEN</b>, <b>GITHUB_TOKEN</b> and <b>EDIT_KEY</b>, then redeploy.</p>`;
  } else if (s.editor) {
    inner = `<h2>Access granted</h2>
      <div class="quote">“Welcome back to the lab, VINYL BOY. This device may add specimens.”<br>-DOCTOR FOUNDSOUND</div>
      <button class="btn" id="lock" style="margin-top:22px;width:100%">Lock this device</button>`;
  } else {
    inner = `<h2>Identify yourself</h2>
      <div class="quote">“HALT. Only authorized VINYL BOYS may add specimens to the archive. Enter the lab key.”<br>-DOCTOR FOUNDSOUND</div>
      <form id="unlock" class="field-stack">
        <input id="key" type="password" autocomplete="current-password" placeholder="Lab key" required>
        <button class="btn primary" type="submit">Enter the lab</button>
        <div class="err" id="err" hidden></div>
      </form>
      <p class="muted">You only do this once on this phone. Forgot it? It's the EDIT_KEY in your Vercel settings.</p>`;
  }
  body().innerHTML = `${grab(false)}<div class="pane"><div class="labs">VINYL BOY LABS · ACCESS CONTROL</div>${inner}</div>`;
  C.showSheet();
  C.$('#lock')?.addEventListener('click', async () => {
    await api('api/lab', { method: 'DELETE' }).catch(() => {});
    s.editor = false; C.rerenderTab(); openLab(); toast('Device locked');
  });
  C.$('#unlock')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Verifying…';
    try {
      await api('api/lab', { method: 'POST', body: JSON.stringify({ key: C.$('#key').value }) });
      s.editor = true; C.rerenderTab(); toast('ACCESS GRANTED');
      if (after) openAdd(new URLSearchParams(after.split('?')[1] || '')); else openLab();
    } catch (err) {
      const el = C.$('#err'); el.hidden = false; el.textContent = err.message === 'Wrong key' ? 'ACCESS DENIED. That is not the lab key.' : err.message;
      btn.disabled = false; btn.textContent = 'Enter the lab';
    }
  });
}

// ---------- Add flow (a small stack of screens inside the sheet) ----------
let flow;
export function openAdd(params) {
  flow = { to: params.get('to') === 'wishlist' ? 'wishlist' : 'collection', stack: [] };
  push(searchView(params.get('q') || ''));
}
function push(view) {
  const top = flow.stack.at(-1); if (top) top.scroll = body().scrollTop;
  flow.stack.push(view); paint(0);
}
function back() { flow.stack.pop(); paint(flow.stack.at(-1).scroll || 0); }
function paint(scroll) {
  const v = flow.stack.at(-1);
  body().innerHTML = grab(flow.stack.length > 1) + `<div class="pane">${v.html()}</div>`;
  C.showSheet();
  body().scrollTop = scroll;
  C.$('[data-back]', body())?.addEventListener('click', back);
  v.mount?.(body());
}

// --- Search ---
function searchView(initial) {
  const v = { q: initial, groups: null, status: 'idle', error: '', chips: [] };
  v.html = () => `
    <div class="labs">NEW SPECIMEN</div>
    <h2>Add to ${flow.to === 'wishlist' ? 'wish list' : 'collection'}</h2>
    <div class="seg"><button data-to="collection" class="${flow.to === 'collection' ? 'on' : ''}">Collection</button><button data-to="wishlist" class="${flow.to === 'wishlist' ? 'on' : ''}">Wish list</button></div>
    <form class="search big" id="sform"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="aq" type="search" enterkeyhint="search" placeholder="Catalog #, artist and album, or barcode" value="${C.esc(v.q)}" autocomplete="off" autocorrect="off"></form>
    <label class="btn camera">${ICON.camera}<span>Snap the cover or barcode</span><input id="photo" type="file" accept="image/*" hidden></label>
    ${v.chips.length ? `<div class="ocr"><div class="muted small">Words the Doctor found. Tap to search:</div><div class="chips wrap">${v.chips.map((c) => `<button class="chip" data-chip="${C.esc(c)}">${C.esc(c)}</button>`).join('')}</div></div>` : ''}
    <div id="aresults">${results(v)}</div>`;
  v.mount = (root) => {
    const input = C.$('#aq', root);
    if (!v.q && v.status === 'idle') setTimeout(() => input.focus(), 350);
    C.$('#sform', root).addEventListener('submit', (e) => { e.preventDefault(); input.blur(); run(input.value); });
    root.querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', () => { flow.to = b.dataset.to; paint(body().scrollTop); }));
    root.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => { input.value = b.dataset.chip; run(b.dataset.chip); }));
    C.$('#photo', root).addEventListener('change', (e) => { const f = e.target.files[0]; if (f) readPhoto(f); e.target.value = ''; });
    root.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => {
      const g = v.groups[Number(b.dataset.group)];
      const exact = g.items.filter((r) => r._cat);
      push(exact.length === 1 ? releaseView(exact[0].id) : g.masterId ? versionsView(g) : releaseView(g.items[0].id));
    }));
  };
  const refresh = () => { if (flow.stack.at(-1) === v) paint(body().scrollTop); };

  async function run(q) {
    q = q.trim(); v.q = q; if (!q) return;
    v.status = 'loading'; refresh();
    try {
      const digits = q.replace(/[\s-]/g, '');
      const path = /^\d{8,14}$/.test(digits)
        ? `/database/search?type=release&barcode=${digits}&per_page=50`
        : `/database/search?type=release&format=Vinyl&per_page=60&q=${encodeURIComponent(q)}`;
      // Anything with a number in it might be a catalog #: search that field too and put its hits first.
      const isBarcode = /^\d{8,14}$/.test(digits);
      const tryCat = !isBarcode && /\d/.test(q) && q.length <= 24;
      const [main, cat] = await Promise.all([
        discogs(path),
        tryCat ? discogs(`/database/search?type=release&format=Vinyl&per_page=50&catno=${encodeURIComponent(q)}`).catch(() => ({ results: [] })) : { results: [] },
      ]);
      const catHits = (cat.results || []).map((r) => ({ ...r, _cat: true }));
      const seen = new Set(catHits.map((r) => r.id));
      const list = [...catHits, ...(main.results || []).filter((r) => !seen.has(r.id))];
      v.groups = group(list, tryCat ? q : null);
      v.status = 'done';
      if (/^\d{8,14}$/.test(digits) && list.length === 1) { refresh(); return push(releaseView(list[0].id)); }
    } catch (e) { v.status = 'error'; v.error = e.message; }
    refresh();
  }

  async function readPhoto(file) {
    v.status = 'photo'; v.chips = []; refresh();
    try {
      const canvas = await toCanvas(file, 1600);
      // 1) A barcode on the back is the most exact match.
      try {
        const { BarcodeDetector } = await import(LIBS.barcode);
        const codes = await new BarcodeDetector({ formats: ['ean_13', 'upc_a', 'upc_e', 'ean_8'] }).detect(canvas);
        if (codes.length) { const code = codes[0].rawValue; C.$('#aq').value = code; return run(code); }
      } catch { /* no barcode reader: fall through to reading text */ }
      // 2) Otherwise read the words on the cover.
      v.status = 'reading'; refresh();
      await loadScript(LIBS.ocr);
      const { data } = await window.Tesseract.recognize(canvas, 'eng');
      const lines = [...new Set(data.text.split('\n').map((l) => l.replace(/[^A-Za-z0-9&' -]/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => (l.match(/[A-Za-z]/g) || []).length >= 3))].slice(0, 8);
      if (!lines.length) { v.status = 'error'; v.error = 'The Doctor could not read any words on that photo. Try a straighter, closer shot, or type it in.'; return refresh(); }
      v.chips = lines;
      const guess = lines.slice(0, 2).join(' ');
      return run(guess);
    } catch (e) { v.status = 'error'; v.error = e.message; refresh(); }
  }

  if (initial) setTimeout(() => run(initial));
  return v;
}

function group(list, catQuery) {
  const map = new Map();
  for (const r of list) {
    const key = r.master_id ? `m${r.master_id}` : `r${r.id}`;
    if (!map.has(key)) {
      const [artist, ...rest] = String(r.title).split(' - ');
      map.set(key, { masterId: r.master_id || null, artist: artist.replace(/\s\(\d+\)/g, '').replace(/\*/g, ''), title: rest.join(' - ') || r.title, cover: null, years: [], items: [] });
    }
    const g = map.get(key);
    g.items.push(r);
    if (r._cat) { g.catMatch = true; g.catno = g.catno || r.catno || catQuery; }
    if (!g.cover && !noImg(r.cover_image)) g.cover = r.cover_image;
    if (r.year) g.years.push(Number(r.year));
  }
  return [...map.values()].map((g) => ({
    ...g,
    owned: g.items.some((r) => C.state.owned.has(r.id)) || (g.masterId && C.state.ownedMasters.has(g.masterId)),
    wanted: g.items.some((r) => C.state.wanted.has(r.id)),
  }));
}

function results(v) {
  if (v.status === 'idle') return `<div class="tips"><div class="quote">“Describe the specimen, VINYL BOY. The catalog # from the spine finds your exact pressing fastest: <i>TMR200</i>. Artist and album works too: <i>white stripes elephant</i>.”<br>-DOCTOR FOUNDSOUND</div></div>`;
  if (v.status === 'loading') return `<div class="working"><span class="spin"></span>Consulting the archives…</div>`;
  if (v.status === 'photo') return `<div class="working"><span class="spin"></span>Analyzing specimen…</div>`;
  if (v.status === 'reading') return `<div class="working"><span class="spin"></span>Reading the cover… (first time takes a few seconds)</div>`;
  if (v.status === 'error') return `<div class="err">${C.esc(v.error)}</div>`;
  if (!v.groups.length) return `<div class="empty"><h3>(0 rows affected)</h3><div class="quote">“No such specimen on Discogs. Try fewer words.”</div></div>`;
  return `<div class="rows-h">${v.groups.length} ${v.groups.length === 1 ? 'album' : 'albums'} found</div>` + v.groups.map((g, i) => {
    const yrs = g.years.length ? (Math.min(...g.years) === Math.max(...g.years) ? Math.min(...g.years) : `${Math.min(...g.years)}–${Math.max(...g.years)}`) : '';
    return `<button class="row" data-group="${i}">${thumb(g.cover, g)}<div class="mid"><div class="t">${C.esc(g.title)}</div><div class="a">${C.esc(g.artist)}</div>
      <div class="meta">${g.catMatch ? `<span class="tag">Catalog # ${C.esc(g.catno)}</span> · ` : ''}${g.masterId ? 'All pressings' : 'Single pressing'}${yrs ? ` · ${yrs}` : ''}${g.owned ? ' · <span class="tag own">On your shelf</span>' : ''}${g.wanted ? ' · <span class="tag">Wanted</span>' : ''}</div></div><span class="chev">›</span></button>`;
  }).join('');
}

const thumb = (src, r) => (noImg(src) ? C.placeholder({ title: r.title || '', artist: r.artist || '' }) : `<div class="cover"><img src="${C.esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`);

// --- Pressing picker ---
function versionsView(g) {
  const v = { versions: [], page: 0, pages: 1, filter: g.catMatch && g.catno ? g.catno : '', country: '', status: 'loading', error: '' };
  const load = async () => {
    try {
      const d = await discogs(`/masters/${g.masterId}/versions?format=Vinyl&per_page=100&sort=released&sort_order=asc&page=${v.page + 1}`);
      v.versions.push(...d.versions); v.page = d.pagination.page; v.pages = d.pagination.pages; v.status = 'done';
    } catch (e) { v.status = 'error'; v.error = e.message; }
    if (flow.stack.at(-1) === v) paint(body().scrollTop);
  };
  v.html = () => {
    const countries = Object.entries(v.versions.reduce((a, x) => ((a[x.country || '?'] = (a[x.country || '?'] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const f = v.filter.toLowerCase().replace(/[\s-]/g, '');
    const list = v.versions.filter((x) => (!v.country || x.country === v.country) &&
      (!f || [x.catno, x.label, x.country, x.released, x.format].join(' ').toLowerCase().replace(/[\s-]/g, '').includes(f)));
    return `
      <div class="vhead">${thumb(g.cover, g)}<div><div class="labs">PRESSING PICKER</div><h2 class="sm">${C.esc(g.title)}</h2><div class="a">${C.esc(g.artist)}</div></div></div>
      <div class="quote">“Check the spine or the label for the catalog number, then select YOUR copy.”</div>
      <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="vf" type="search" placeholder="Catalog #, label, country or year" value="${C.esc(v.filter)}" autocomplete="off" autocorrect="off" spellcheck="false"></label>
      ${countries.length > 1 ? `<div class="chips">${[['', v.versions.length], ...countries].map(([c, n]) => `<button class="chip ${c === v.country ? 'on' : ''}" data-country="${C.esc(c)}">${c ? C.esc(c) : 'All'}<span class="n">${n}</span></button>`).join('')}</div>` : ''}
      ${v.status === 'loading' ? `<div class="working"><span class="spin"></span>Retrieving every known pressing…</div>` : v.status === 'error' ? `<div class="err">${C.esc(v.error)}</div>` : ''}
      <div id="vlist">${list.map(vrow).join('') || (v.status === 'done' ? '<div class="muted pad">No pressing matches that. Try just the numbers from the catalog #.</div>' : '')}</div>
      ${v.page < v.pages && v.status === 'done' ? `<button class="btn" id="more" style="width:100%;margin-top:12px">Load more pressings</button>` : ''}`;
  };
  v.mount = (root) => {
    const input = C.$('#vf', root);
    input.addEventListener('input', () => {
      v.filter = input.value;
      // Re-render only the list so the keyboard stays up.
      const f = v.filter.toLowerCase().replace(/[\s-]/g, '');
      C.$('#vlist', root).innerHTML = v.versions.filter((x) => (!v.country || x.country === v.country) && (!f || [x.catno, x.label, x.country, x.released, x.format].join(' ').toLowerCase().replace(/[\s-]/g, '').includes(f))).map(vrow).join('') || '<div class="muted pad">No pressing matches that. Try just the numbers from the catalog #.</div>';
    });
    root.querySelectorAll('[data-country]').forEach((b) => b.addEventListener('click', () => { v.country = b.dataset.country; paint(body().scrollTop); }));
    C.$('#more', root)?.addEventListener('click', () => { v.status = 'loading'; paint(body().scrollTop); load(); });
    root.addEventListener('click', (e) => { const r = e.target.closest('[data-release]'); if (r) push(releaseView(Number(r.dataset.release))); });
  };
  load();
  return v;
}

function vrow(x) {
  const owned = C.state.owned.has(x.id), wanted = C.state.wanted.has(x.id);
  return `<button class="row vrow" data-release="${x.id}">${thumb(x.thumb, { title: x.title, artist: '' })}<div class="mid">
    <div class="t">${C.esc(x.label)} · <span class="cat">${C.esc(x.catno)}</span></div>
    <div class="a">${C.esc(x.country || 'Unknown')} · ${C.esc(x.released || '?')}</div>
    <div class="meta">${C.esc(x.format)}${owned ? ' · <span class="tag own">On your shelf</span>' : ''}${wanted ? ' · <span class="tag">Wanted</span>' : ''}</div>
    </div><span class="chev">›</span></button>`;
}

// --- Confirm a pressing and save it ---
function guessSection(r) {
  const fmt = (r.formats || []).flatMap((f) => [f.name, ...(f.descriptions || [])]).join(' ');
  const text = `${r.title} ${(r.styles || []).join(' ')} ${(r.genres || []).join(' ')}`;
  if (/Box Set/.test(fmt)) return 'Box Sets';
  if (/7"/.test(fmt)) return '45s';
  if (/christmas|holiday|xmas/i.test(text)) return 'Christmas';
  if (/disney/i.test(`${(r.labels || []).map((l) => l.name).join(' ')} ${r.title}`)) return 'Disney';
  if (/Stage & Screen|Soundtrack|Score/.test(text)) return 'Soundtracks';
  return 'Standard';
}

function releaseView(id) {
  const v = { r: null, status: 'loading', error: '', saving: false };
  (async () => {
    try { v.r = await discogs(`/releases/${id}`); v.status = 'done'; } catch (e) { v.status = 'error'; v.error = e.message; }
    if (flow.stack.at(-1) === v) paint(body().scrollTop);
  })();
  v.html = () => {
    if (v.status === 'loading') return `<div class="working" style="margin-top:40px"><span class="spin"></span>Examining the pressing…</div>`;
    if (v.status === 'error') return `<div class="err">${C.esc(v.error)}</div>`;
    const r = v.r;
    const artist = (r.artists || []).map((a) => (a.anv || a.name).replace(/\s\(\d+\)/g, '') + (a.join && a.join !== ',' ? ` ${a.join}` : '')).join(' ').replace(/\s+,/g, ',');
    const imgs = (r.images || []).filter((i) => !noImg(i.uri));
    const matrix = (r.identifiers || []).filter((i) => /matrix|runout/i.test(i.type));
    const barcode = (r.identifiers || []).find((i) => i.type === 'Barcode');
    const fmt = (r.formats || []).map((f) => [f.qty > 1 ? `${f.qty}×` : '', f.name, ...(f.descriptions || []), f.text].filter(Boolean).join(' ')).join(' + ');
    const owned = C.state.owned.has(r.id);
    const sect = guessSection(r);
    const secs = [...new Set([...C.SECTION_ORDER, ...C.sections()])];
    const wish = flow.to === 'wishlist';
    return `
      ${imgs.length ? `<div class="imgstrip">${imgs.map((i) => `<img src="${C.esc(i.uri)}" alt="" loading="lazy" referrerpolicy="no-referrer">`).join('')}</div>${imgs.length > 1 ? '<div class="muted small center">Swipe for labels and back cover</div>' : ''}` : ''}
      <div class="titleblock"><h2>${C.esc(r.title)}</h2><div class="a">${C.esc(artist)}</div>
        <div class="pills"><span class="pill">${C.esc(r.country || '?')}</span>${r.year ? `<span class="pill">${r.year}</span>` : ''}${owned ? '<span class="pill warn">Already on your shelf</span>' : ''}</div></div>
      <div class="facts" style="margin-top:16px">
        ${[['Label', (r.labels || []).map((l) => `${l.name.replace(/\s\(\d+\)/g, '')} – ${l.catno}`).join('\n')], ['Format', fmt], ['Released', r.released_formatted || r.released], ['Barcode', barcode?.value],
           ['Matrix / runout', matrix.map((m) => [m.value, m.description].filter(Boolean).join(' · ')).join('\n')], ['Discogs', r.community ? `${r.community.have.toLocaleString()} have · ${r.community.want.toLocaleString()} want` : '']]
          .filter(([, x]) => x).map(([k, x]) => `<div class="f"><span>${k}</span><span class="pre">${C.esc(x)}</span></div>`).join('')}
      </div>
      <form id="addform" class="field-stack" style="margin-top:20px">
        <div class="seg"><button type="button" data-to="collection" class="${!wish ? 'on' : ''}">Collection</button><button type="button" data-to="wishlist" class="${wish ? 'on' : ''}">Wish list</button></div>
        ${wish ? '' : `
        <label class="fld"><span>Shelf section</span><select name="section">${secs.map((s) => `<option ${s === sect ? 'selected' : ''}>${C.esc(s)}</option>`).join('')}</select></label>
        <div class="two">
          <label class="fld"><span>Record</span><select name="mediaCondition"><option value="">Not graded</option>${GRADES.map((g) => `<option value="${g}">${g.match(/\((.+)\)/)[1]}</option>`).join('')}</select></label>
          <label class="fld"><span>Sleeve</span><select name="sleeveCondition"><option value="">Not graded</option>${GRADES.map((g) => `<option value="${g}">${g.match(/\((.+)\)/)[1]}</option>`).join('')}</select></label>
        </div>`}
        <label class="fld"><span>Notes</span><textarea name="notes" rows="2" placeholder="${wish ? 'Where you saw it, price to beat…' : 'Where you found it, what you paid…'}"></textarea></label>
        <button class="btn primary" type="submit" ${v.saving ? 'disabled' : ''}>${v.saving ? 'Cataloguing…' : wish ? 'Add to wish list' : 'Add to collection'}</button>
        <div class="err" id="saveerr" hidden></div>
      </form>
      <a class="link center" href="${C.esc(r.uri)}" target="_blank" rel="noopener">See this pressing on Discogs</a>`;
  };
  v.mount = (root) => {
    const form = C.$('#addform', root); if (!form) return;
    root.querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', () => { flow.to = b.dataset.to; paint(body().scrollTop); }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(form));
      const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Cataloguing…';
      try {
        const { record, list } = await api('api/records', { method: 'POST', body: JSON.stringify({ releaseId: v.r.id, list: flow.to, ...fd }) });
        if (list === 'wishlist') { C.state.wishlist = C.state.wishlist.filter((x) => x.id !== record.id).concat(record); } else C.state.records.push(record);
        C.reindex(); C.rerenderTab();
        toast(list === 'wishlist' ? 'SPECIMEN REQUESTED' : 'SPECIMEN ACQUIRED');
        location.replace(`#/r/${encodeURIComponent(record.id)}`);
      } catch (err) {
        const el = C.$('#saveerr', root); el.hidden = false; el.textContent = err.message;
        btn.disabled = false; btn.textContent = flow.to === 'wishlist' ? 'Add to wish list' : 'Add to collection';
      }
    });
  };
  return v;
}

// ---------- Helpers ----------
async function toCanvas(file, max) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const loaded = {};
function loadScript(src) {
  return (loaded[src] ||= new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load the photo reader. Check your connection.'));
    document.head.append(s);
  }));
}
