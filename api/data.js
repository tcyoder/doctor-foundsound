// Everything the app shows, read fresh from the repo.
import { readFile, canWrite } from '../lib/store.mjs';
import { isEditor } from '../lib/auth.mjs';

export default async function handler(req, res) {
  try {
    const [c, w, s] = await Promise.all(['collection.json', 'wishlist.json', 'stats.json'].map((f) => readFile(f).catch(() => ({ doc: {} }))));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ collection: c.doc, wishlist: w.doc, stats: s.doc, editor: isEditor(req), canSave: canWrite() && Boolean(process.env.EDIT_KEY) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
