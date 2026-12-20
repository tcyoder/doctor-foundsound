// Add a record to the collection or wish list.
// POST { releaseId, list: 'collection'|'wishlist', section, mediaCondition, sleeveCondition, notes }
import { discogs, newRecord, priceFor } from '../lib/discogs.mjs';
import { updateFile } from '../lib/store.mjs';
import { requireEditor } from '../lib/auth.mjs';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
const str = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : null);

export default async function handler(req, res) {
  if (!requireEditor(req, res)) return;
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};
  const releaseId = Number(b.releaseId);
  const list = b.list === 'wishlist' ? 'wishlist' : 'collection';
  if (!releaseId) return res.status(400).json({ error: 'releaseId is required' });

  try {
    const { json: release } = await discogs(`/releases/${releaseId}`);
    const mediaCondition = str(b.mediaCondition, 40) || null;
    const rec = newRecord(release, {
      dateAdded: today(),
      notes: str(b.notes) || '',
      ...(list === 'collection'
        ? { section: str(b.section, 40) || 'Standard', mediaCondition, sleeveCondition: str(b.sleeveCondition, 40) || null, rating: null }
        : {}),
    });
    const lowest = rec._lowest; delete rec._lowest;
    rec.price = await priceFor(releaseId, mediaCondition, lowest);

    const name = list === 'wishlist' ? 'wishlist.json' : 'collection.json';
    const saved = await updateFile(name, (doc) => {
      const items = list === 'wishlist' ? (doc.items ||= []) : (doc.records ||= []);
      if (list === 'wishlist') {
        rec.id = `w${releaseId}`;
        const at = items.findIndex((x) => x.id === rec.id);
        if (at >= 0) items[at] = { ...items[at], ...rec }; else items.push(rec);
      } else {
        const n = items.filter((x) => x.releaseId === releaseId).length;
        let k = n + 1; while (items.some((x) => x.id === `d${releaseId}-${k}`)) k++;
        rec.id = `d${releaseId}-${k}`;
        items.push(rec);
      }
      return rec;
    }, `${list === 'wishlist' ? 'Wish list' : 'Add'}: ${rec.artist} – ${rec.title}`);
    res.json({ record: saved, list });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
}
