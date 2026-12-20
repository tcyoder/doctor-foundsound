// Change the collection and wish list.
//   POST   { releaseId, list, section, mediaCondition, sleeveCondition, notes }  add a record
//   POST   { action: 'move', id, section, mediaCondition, sleeveCondition }      wish list → collection
//   PATCH  { id, set: { section, mediaCondition, sleeveCondition, notes, rating }, releaseId?, clearCover? }
//   DELETE ?id=...
import { discogs, newRecord, priceFor } from '../lib/discogs.mjs';
import { updateFile } from '../lib/store.mjs';
import { requireEditor } from '../lib/auth.mjs';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
const str = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
const fileFor = (id) => (String(id).startsWith('w') ? 'wishlist.json' : 'collection.json');
const listOf = (doc) => doc.records || (doc.items ||= []);
const label = (r) => `${r.artist} – ${r.title}`;

// Fresh Discogs facts for a release, with the price for this copy's condition.
async function fromDiscogs(releaseId, extra, condition) {
  const { json: release } = await discogs(`/releases/${releaseId}`);
  const rec = newRecord(release, extra);
  const lowest = rec._lowest; delete rec._lowest;
  if (extra.wish) { rec.lowest = lowest; delete rec.wish; }
  rec.price = await priceFor(releaseId, condition, lowest);
  return rec;
}

function cleanSet(set = {}) {
  const out = {};
  if ('section' in set) out.section = str(set.section, 40) || 'Standard';
  if ('mediaCondition' in set) out.mediaCondition = str(set.mediaCondition, 40) || null;
  if ('sleeveCondition' in set) out.sleeveCondition = str(set.sleeveCondition, 40) || null;
  if ('notes' in set) out.notes = str(set.notes) || '';
  if ('rating' in set) { const n = Number(set.rating); out.rating = n >= 1 && n <= 5 ? Math.round(n) : null; }
  return out;
}

export default async function handler(req, res) {
  if (!requireEditor(req, res)) return;
  const b = req.body || {};
  try {
    // ---- Add ----
    if (req.method === 'POST' && !b.action) {
      const releaseId = Number(b.releaseId);
      const list = b.list === 'wishlist' ? 'wishlist' : 'collection';
      if (!releaseId) return res.status(400).json({ error: 'releaseId is required' });
      const mediaCondition = str(b.mediaCondition, 40) || null;
      const rec = await fromDiscogs(releaseId, {
        dateAdded: today(),
        notes: str(b.notes) || '',
        ...(list === 'collection' ? { section: str(b.section, 40) || 'Standard', mediaCondition, sleeveCondition: str(b.sleeveCondition, 40) || null, rating: null } : { wish: true }),
      }, mediaCondition);
      const saved = await updateFile(list === 'wishlist' ? 'wishlist.json' : 'collection.json', (doc) => {
        const items = listOf(doc);
        if (list === 'wishlist') {
          rec.id = `w${releaseId}`;
          const at = items.findIndex((x) => x.id === rec.id);
          if (at >= 0) items[at] = { ...items[at], ...rec }; else items.push(rec);
        } else {
          let k = 1; while (items.some((x) => x.id === `d${releaseId}-${k}`)) k++;
          rec.id = `d${releaseId}-${k}`;
          items.push(rec);
        }
        return rec;
      }, `${list === 'wishlist' ? 'Wish list' : 'Add'}: ${label(rec)}`);
      return res.json({ record: saved, list });
    }

    // ---- Move from wish list to collection ----
    if (req.method === 'POST' && b.action === 'move') {
      let wish;
      await updateFile('wishlist.json', (doc) => {
        const items = listOf(doc);
        wish = items.find((x) => x.id === b.id);
        if (!wish) throw Object.assign(new Error('That record is no longer on the wish list.'), { status: 404 });
        doc.items = items.filter((x) => x.id !== b.id);
      }, `Got it: ${b.id}`);
      const set = cleanSet({ section: b.section, mediaCondition: b.mediaCondition, sleeveCondition: b.sleeveCondition });
      const rec = await updateFile('collection.json', (doc) => {
        const items = listOf(doc);
        let k = 1; while (items.some((x) => x.id === `d${wish.releaseId}-${k}`)) k++;
        const { lowest, anyPressing, ...keep } = wish;
        const r = { ...keep, ...set, id: `d${wish.releaseId}-${k}`, dateAdded: today(), rating: null };
        items.push(r);
        return r;
      }, `Got it: ${label(wish)}`);
      return res.json({ record: rec, removed: b.id });
    }

    // ---- Edit ----
    if (req.method === 'PATCH') {
      const id = String(b.id || '');
      const set = cleanSet(b.set);
      if (b.clearCover) set.customCover = null;
      let fresh = null;
      if (b.releaseId) {
        // Switching to a different pressing: new Discogs facts, keep your own details.
        fresh = await fromDiscogs(Number(b.releaseId), {}, set.mediaCondition);
      }
      const rec = await updateFile(fileFor(id), (doc) => {
        const r = listOf(doc).find((x) => x.id === id);
        if (!r) throw Object.assign(new Error('Record not found'), { status: 404 });
        if (fresh) {
          const keep = { id: r.id, section: r.section, dateAdded: r.dateAdded, notes: r.notes, rating: r.rating, mediaCondition: r.mediaCondition, sleeveCondition: r.sleeveCondition, customCover: r.customCover };
          for (const k of Object.keys(r)) delete r[k];
          Object.assign(r, fresh, keep);
        }
        Object.assign(r, set);
        if (r.customCover === null) delete r.customCover;
        return r;
      }, `Edit: ${id}`);
      return res.json({ record: rec });
    }

    // ---- Delete ----
    if (req.method === 'DELETE') {
      const id = String(req.query.id || '');
      await updateFile(fileFor(id), (doc) => {
        const items = listOf(doc);
        const r = items.find((x) => x.id === id);
        if (!r) throw Object.assign(new Error('Record not found'), { status: 404 });
        if (doc.records) doc.records = items.filter((x) => x.id !== id); else doc.items = items.filter((x) => x.id !== id);
      }, `Remove: ${id}`);
      return res.json({ removed: id });
    }

    res.status(405).end();
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
}
