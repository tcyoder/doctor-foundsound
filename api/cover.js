// Your own cover photos.
//   GET  ?f=d123-1.jpg        the image
//   POST { id, image }        image is a base64 JPEG; saves it and points the record at it
import { readRaw, writeRaw, updateFile } from '../lib/store.mjs';
import { requireEditor } from '../lib/auth.mjs';

const okName = (f) => /^[a-z0-9-]+\.jpg$/i.test(f || '');

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const f = String(req.query.f || '');
    if (!okName(f)) return res.status(400).end();
    const buf = await readRaw(`data/covers/${f}`);
    if (!buf) return res.status(404).end();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.end(buf);
  }
  if (req.method !== 'POST') return res.status(405).end();
  if (!requireEditor(req, res)) return;
  const { id, image } = req.body || {};
  if (!/^[dw]\d+(-\d+)?$/.test(String(id)) || typeof image !== 'string' || image.length > 4_000_000) return res.status(400).json({ error: 'Bad photo' });
  try {
    const name = `${id}.jpg`;
    await writeRaw(`data/covers/${name}`, image.replace(/^data:image\/\w+;base64,/, ''), `Cover photo: ${id}`);
    const rec = await updateFile(String(id).startsWith('w') ? 'wishlist.json' : 'collection.json', (doc) => {
      const r = (doc.records || doc.items || []).find((x) => x.id === id);
      if (!r) throw Object.assign(new Error('Record not found'), { status: 404 });
      r.customCover = `api/cover?f=${name}&v=${Date.now()}`;
      return r;
    }, `Use cover photo: ${id}`);
    res.json({ record: rec });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
}
