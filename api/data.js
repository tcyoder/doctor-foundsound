// Everything the app shows, read fresh from the repo.
import { readFile, canWrite } from '../lib/store.mjs';
import { isEditor } from '../lib/auth.mjs';

export default async function handler(req, res) {
  try {
    const [c, w, s, l] = await Promise.all(['collection.json', 'wishlist.json', 'stats.json', 'lists.json'].map((f) => readFile(f).catch(() => ({ doc: {} }))));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ collection: c.doc, wishlist: w.doc, stats: s.doc, lists: l.doc, editor: isEditor(req), canSave: canWrite() && Boolean(process.env.EDIT_KEY) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
