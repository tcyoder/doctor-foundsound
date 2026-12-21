// Your own lists of albums (a top 10, records for a rainy Sunday...).
//   POST   { name, ranked, note, items }       new list
//   PATCH  { id, set: { name, ranked, note, items } }   items is the whole ordered list of record ids
//   DELETE ?id=...
import { updateFile } from '../lib/store.mjs';
import { requireEditor } from '../lib/auth.mjs';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && /^[dw]\d+(-\d+)?$/.test(x)))].slice(0, 500) : []);

function clean(set = {}) {
  const out = {};
  if ('name' in set) out.name = str(set.name, 80) || 'Untitled list';
  if ('note' in set) out.note = str(set.note, 500);
  if ('ranked' in set) out.ranked = Boolean(set.ranked);
  if ('items' in set) out.items = ids(set.items);
  return out;
}

export default async function handler(req, res) {
  if (!requireEditor(req, res)) return;
  const b = req.body || {};
  try {
    if (req.method === 'POST') {
      const list = { id: `l${Date.now().toString(36)}`, name: 'Untitled list', note: '', ranked: false, items: [], ...clean(b), created: new Date().toISOString().slice(0, 10) };
      await updateFile('lists.json', (doc) => { (doc.lists ||= []).push(list); }, `New list: ${list.name}`);
      return res.json({ list });
    }
    if (req.method === 'PATCH') {
      const list = await updateFile('lists.json', (doc) => {
        const l = (doc.lists ||= []).find((x) => x.id === b.id);
        if (!l) throw Object.assign(new Error('List not found'), { status: 404 });
        Object.assign(l, clean(b.set));
        return l;
      }, `Edit list: ${b.id}`);
      return res.json({ list });
    }
    if (req.method === 'DELETE') {
      const id = String(req.query.id || '');
      await updateFile('lists.json', (doc) => {
        const before = (doc.lists ||= []).length;
        doc.lists = doc.lists.filter((x) => x.id !== id);
        if (doc.lists.length === before) throw Object.assign(new Error('List not found'), { status: 404 });
      }, `Delete list: ${id}`);
      return res.json({ removed: id });
    }
    res.status(405).end();
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
}
