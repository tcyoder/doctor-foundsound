// Lists: your own sets of albums (a top 10, records for a rainy Sunday), shown by their covers.
let C; // shared helpers from app.js
export function setupLists(ctx) { C = ctx; }

const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  disc: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>',
};
const listById = (id) => C.state.lists.find((l) => l.id === id);
const recordsOf = (l) => l.items.map((id) => C.state.byId.get(id)).filter(Boolean);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

async function api(url, opts = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}
async function saveList(id, set) {
  const { list } = await api('api/lists', { method: 'PATCH', body: JSON.stringify({ id, set }) });
  const at = C.state.lists.findIndex((l) => l.id === id);
  C.state.lists[at] = list;
  return list;
}

// ---------- Lists tab ----------
function mosaic(l) {
  const recs = recordsOf(l).slice(0, 4);
  if (!recs.length) return `<div class="mosaic blank">${ICON.disc}</div>`;
  if (recs.length < 4) return `<div class="mosaic one">${C.cover(recs[0], { badge: false })}</div>`;
  return `<div class="mosaic">${recs.map((r) => C.cover(r, { badge: false })).join('')}</div>`;
}

export function renderLists() {
  const L = C.state.lists;
  C.$('#view').innerHTML = `<header class="top">${C.labButton()}<div class="labs">VINYL BOY LABS</div><h1>Lists</h1>
      <div class="sub"><b>${L.length}</b> ${L.length === 1 ? 'list' : 'lists'}</div></header>
    ${L.length ? `<div class="listgrid">${L.map((l) => `<a class="listcard" href="#/list/${C.esc(l.id)}">${mosaic(l)}
        <div class="t">${C.esc(l.name)}</div><div class="a">${plural(recordsOf(l).length, 'album')}${l.ranked ? ' · Ranked' : ''}</div></a>`).join('')}</div>`
      : `<div class="empty"><h3>No lists yet</h3><div class="quote">“BOYS — organize your specimens into EXPERIMENTS. A top 10. Music for a rainy Sunday. Records for the drive to the lake.”<br>-DOCTOR FOUNDSOUND</div></div>`}
    ${C.state.editor ? `<button class="fab" data-newlist aria-label="New list">${ICON.plus}</button>` : ''}`;
}

// ---------- One list ----------
const reorder = { id: null, items: [] };

export function renderListPage(id) {
  const l = listById(id);
  if (!l) { C.$('#view').innerHTML = `<header class="top"><a class="backlink" href="#/lists">${ICON.back}Lists</a><h1>List not found</h1></header>`; return; }
  const recs = recordsOf(l);
  const ed = C.state.editor;
  const editing = reorder.id === id;
  C.$('#view').innerHTML = `<header class="top"><a class="backlink" href="#/lists">${ICON.back}Lists</a>
      <h1 style="margin-top:6px">${C.esc(l.name)}</h1>
      <div class="sub"><b>${recs.length}</b> ${recs.length === 1 ? 'album' : 'albums'}${l.ranked ? ' · Ranked' : ''}</div>
      ${l.note ? `<div class="listnote">${C.esc(l.note)}</div>` : ''}
      ${ed ? `<div class="listbar">${editing
        ? `<button class="btn primary" data-saveorder>Save order</button><button class="btn" data-cancelorder>Cancel</button>`
        : `<button class="btn primary" data-pick="${C.esc(id)}">${ICON.plus}Add albums</button>${recs.length > 1 ? `<button class="btn" data-reorder>Reorder</button>` : ''}<button class="btn" data-editlist="${C.esc(id)}">Edit</button>`}</div>` : ''}
    </header>
    ${editing ? reorderView() : !recs.length ? `<div class="empty"><h3>An empty experiment</h3><div class="quote">“Add some specimens to this list, VINYL BOY.”</div></div>`
      : l.ranked ? rankedView(recs) : `<div class="wall">${recs.map((r) => `<button class="tile" data-open="${C.esc(r.id)}" aria-label="${C.esc(`${r.title} by ${r.artist}`)}">${C.cover(r, { badge: false })}</button>`).join('')}</div>`}
    <div style="height:24px"></div>`;

  const v = C.$('#view');
  v.querySelector('[data-reorder]')?.addEventListener('click', () => { reorder.id = id; reorder.items = recs.map((r) => r.id); renderListPage(id); });
  v.querySelector('[data-cancelorder]')?.addEventListener('click', () => { reorder.id = null; renderListPage(id); });
  v.querySelector('[data-saveorder]')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true; e.currentTarget.textContent = 'Saving…';
    try { await saveList(id, { items: reorder.items }); reorder.id = null; C.toast('ORDER SAVED'); renderListPage(id); }
    catch (err) { C.toast(err.message); renderListPage(id); }
  });
  v.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => {
    const [i, d] = b.dataset.move.split(',').map(Number), j = i + d, it = reorder.items;
    if (d === 0) it.splice(i, 1); else if (j >= 0 && j < it.length) [it[i], it[j]] = [it[j], it[i]];
    const y = window.scrollY; renderListPage(id); window.scrollTo(0, y);
  }));
}

function rankedView(recs) {
  const [first, ...rest] = recs;
  return `<button class="rankhero" data-open="${C.esc(first.id)}">
      <div class="art">${C.cover(first, { badge: false })}</div>
      <div class="meta"><div class="num">1</div><div class="t">${C.esc(first.title)}</div><div class="a">${C.esc(first.artist)}</div>${first.year ? `<div class="y">${first.year}</div>` : ''}</div>
    </button>
    ${rest.length ? `<div class="grid ranked">${rest.map((r, i) => `<button class="card" data-open="${C.esc(r.id)}"><div class="rankwrap">${C.cover(r, { badge: false })}<span class="rank">${i + 2}</span></div>
      <div class="t">${C.esc(r.title)}</div><div class="a">${C.esc(r.artist)}</div></button>`).join('')}</div>` : ''}`;
}

function reorderView() {
  const n = reorder.items.length;
  return `<div class="list">${reorder.items.map((rid, i) => {
    const r = C.state.byId.get(rid); if (!r) return '';
    return `<div class="row ordrow"><span class="ordn">${i + 1}</span>${C.cover(r, { badge: false })}<div class="mid"><div class="t">${C.esc(r.title)}</div><div class="a">${C.esc(r.artist)}</div></div>
      <button class="mini" data-move="${i},-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${ICON.up}</button>
      <button class="mini" data-move="${i},1" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">${ICON.down}</button>
      <button class="mini red" data-move="${i},0" aria-label="Remove from list">${ICON.x}</button></div>`;
  }).join('')}</div>`;
}

// ---------- Sheets ----------
const body = () => C.$('#sheet-body');
const grab = () => `<div class="grab"><span class="handle"></span><button class="icon-btn" data-close aria-label="Close">${ICON.close}</button><span></span></div>`;

// New list, or rename / re-describe / delete one.
function openListForm(id, firstItems = []) {
  const l = id ? listById(id) : { name: '', note: '', ranked: false };
  let ranked = l.ranked, armed = false;
  const paint = () => {
    body().innerHTML = `${grab()}<div class="pane">
      <div class="labs">VINYL BOY LABS · NEW EXPERIMENT</div><h2>${id ? 'Edit list' : 'New list'}</h2>
      <form id="lform" class="field-stack">
        <label class="fld"><span>Name</span><input name="name" value="${C.esc(l.name)}" placeholder="Top 10, Rainy Sunday, Road trip…" required maxlength="80"></label>
        <div class="fld"><span>Kind</span><div class="seg" style="margin:0"><button type="button" data-ranked="1" class="${ranked ? 'on' : ''}">Ranked</button><button type="button" data-ranked="0" class="${!ranked ? 'on' : ''}">Unranked</button></div></div>
        <div class="muted small">${ranked ? 'Numbered, with #1 shown large. Good for a top 10.' : 'A wall of covers. Good for moods and occasions.'}</div>
        <label class="fld"><span>Note</span><textarea name="note" rows="2" placeholder="What this list is for">${C.esc(l.note || '')}</textarea></label>
        <button class="btn primary" type="submit">${id ? 'Save' : firstItems.length ? 'Create with this album' : 'Create and add albums'}</button>
        <div class="err" id="lerr" hidden></div>
      </form>
      ${id ? `<button class="btn danger ${armed ? 'armed' : ''}" id="ldel">${armed ? 'Tap again to delete this list' : 'Delete list'}</button><div class="muted small center" style="margin-top:8px">Deleting a list keeps the records on your shelf.</div>` : ''}
    </div>`;
    const root = body();
    root.querySelectorAll('[data-ranked]').forEach((b) => b.addEventListener('click', () => { Object.assign(l, Object.fromEntries(new FormData(C.$('#lform')))); ranked = b.dataset.ranked === '1'; paint(); }));
    C.$('#lform', root).addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        if (id) { await saveList(id, { name: fd.name, note: fd.note, ranked }); C.toast('LIST UPDATED'); C.closeSheet(); C.rerenderTab(); return; }
        const { list } = await api('api/lists', { method: 'POST', body: JSON.stringify({ name: fd.name, note: fd.note, ranked, items: firstItems }) });
        C.state.lists.push(list); C.toast('EXPERIMENT CREATED');
        C.closeSheet();
        location.hash = `#/list/${list.id}`;
        if (!firstItems.length) setTimeout(() => openPicker(list.id), 350);
      } catch (err) { const el = C.$('#lerr'); el.hidden = false; el.textContent = err.message; btn.disabled = false; btn.textContent = 'Try again'; }
    });
    C.$('#ldel', root)?.addEventListener('click', async (e) => {
      if (!armed) { armed = true; paint(); setTimeout(() => { if (armed) { armed = false; if (C.$('#ldel')) paint(); } }, 4000); return; }
      e.currentTarget.disabled = true; e.currentTarget.textContent = 'Deleting…';
      try {
        await api(`api/lists?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        C.state.lists = C.state.lists.filter((x) => x.id !== id);
        C.toast('LIST DELETED'); C.closeSheet(); location.hash = '#/lists';
      } catch (err) { C.toast(err.message); }
    });
  };
  paint(); C.showSheet(); body().scrollTop = 0;
  if (!id) setTimeout(() => C.$('#lform input[name=name]')?.focus(), 350);
}

// Choose albums for a list from your shelf (and wish list).
function openPicker(id) {
  const l = listById(id); if (!l) return;
  const chosen = new Set(l.items);
  const pool = [...C.state.records].sort((a, b) => a.artistSort.localeCompare(b.artistSort) || a.title.localeCompare(b.title)).concat(C.state.wishlist);
  let q = '';
  const rows = () => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = pool.filter((r) => !words.length || words.every((w) => `${r.artist} ${r.title} ${r.label} ${r.catno} ${r.year}`.toLowerCase().includes(w)));
    return list.slice(0, 400).map((r) => `<button class="row pickrow ${chosen.has(r.id) ? 'on' : ''}" data-toggle="${C.esc(r.id)}">${C.cover(r, { badge: false })}
      <div class="mid"><div class="t">${C.esc(r.title)}</div><div class="a">${C.esc(r.artist)}${r.wish ? ' · Wish list' : ''}</div></div>
      <span class="tick" aria-label="${chosen.has(r.id) ? 'In list' : 'Not in list'}">${chosen.has(r.id) ? ICON.check : ''}</span></button>`).join('') || '<div class="muted pad">Nothing matches.</div>';
  };
  body().innerHTML = `${grab()}<div class="pane">
      <div class="labs">ADD ALBUMS</div><h2 class="sm">${C.esc(l.name)}</h2>
      <label class="search" style="margin-top:10px"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="pq" type="search" placeholder="Search your shelf" autocomplete="off" autocorrect="off" spellcheck="false"></label>
      <div id="prows" style="margin-top:6px">${rows()}</div>
    </div>
    <div class="savebar"><button class="btn primary" id="psave">Save · ${plural(chosen.size, 'album')}</button></div>`;
  C.showSheet(); body().scrollTop = 0;
  const root = body();
  C.$('#pq', root).addEventListener('input', (e) => { q = e.target.value; C.$('#prows', root).innerHTML = rows(); });
  C.$('#prows', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-toggle]'); if (!b) return;
    const rid = b.dataset.toggle;
    if (chosen.has(rid)) chosen.delete(rid); else chosen.add(rid);
    b.classList.toggle('on', chosen.has(rid));
    b.querySelector('.tick').innerHTML = chosen.has(rid) ? ICON.check : '';
    C.$('#psave', root).textContent = `Save · ${plural(chosen.size, 'album')}`;
  });
  C.$('#psave', root).addEventListener('click', async (e) => {
    e.currentTarget.disabled = true; e.currentTarget.textContent = 'Saving…';
    // Keep the order you had, then add new picks in the order you tapped them.
    const items = [...l.items.filter((x) => chosen.has(x)), ...[...chosen].filter((x) => !l.items.includes(x))];
    try { await saveList(id, { items }); C.toast('LIST UPDATED'); C.closeSheet(); C.rerenderTab(); }
    catch (err) { C.toast(err.message); e.currentTarget.disabled = false; e.currentTarget.textContent = 'Try again'; }
  });
}

// From a record: tick the lists it belongs on.
function openAddToList(rid) {
  const r = C.state.byId.get(rid); if (!r) return;
  const paint = () => {
    body().innerHTML = `<div class="grab"><span class="handle"></span><button class="icon-btn" data-backrec aria-label="Back">${ICON.back}</button><button class="icon-btn" data-close aria-label="Close">${ICON.close}</button></div>
    <div class="pane"><div class="labs">ADD TO LIST</div><h2 class="sm">${C.esc(r.title)}</h2><div class="muted">${C.esc(r.artist)}</div>
      <div class="list" style="padding:0;margin-top:12px">${C.state.lists.map((l) => `<button class="row pickrow ${l.items.includes(rid) ? 'on' : ''}" data-tl="${C.esc(l.id)}">${mosaic(l)}
        <div class="mid"><div class="t">${C.esc(l.name)}</div><div class="a">${plural(recordsOf(l).length, 'album')}${l.ranked ? ' · Ranked' : ''}</div></div>
        <span class="tick">${l.items.includes(rid) ? ICON.check : ''}</span></button>`).join('')}</div>
      <button class="btn" id="newwith" style="width:100%;margin-top:16px">${ICON.plus}New list with this album</button>
    </div>`;
    const root = body();
    C.$('[data-backrec]', root).addEventListener('click', () => C.openSheet(rid));
    C.$('#newwith', root).addEventListener('click', () => openListForm(null, [rid]));
    root.querySelectorAll('[data-tl]').forEach((b) => b.addEventListener('click', async () => {
      const l = listById(b.dataset.tl), has = l.items.includes(rid);
      b.disabled = true; b.querySelector('.tick').innerHTML = '<span class="spin"></span>';
      try { await saveList(l.id, { items: has ? l.items.filter((x) => x !== rid) : [...l.items, rid] }); C.toast(has ? 'REMOVED FROM LIST' : 'ADDED TO LIST'); C.rerenderTab(); }
      catch (err) { C.toast(err.message); }
      paint();
    }));
  };
  paint(); C.showSheet(); body().scrollTop = 0;
}

// The lists a record is on, for its page.
export function listsFor(rid) { return C.state.lists.filter((l) => l.items.includes(rid)); }

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-newlist]')) return openListForm(null);
  const p = e.target.closest('[data-pick]'); if (p) return openPicker(p.dataset.pick);
  const ed = e.target.closest('[data-editlist]'); if (ed) return openListForm(ed.dataset.editlist);
  const at = e.target.closest('[data-addtolist]'); if (at) return openAddToList(at.dataset.addtolist);
});
