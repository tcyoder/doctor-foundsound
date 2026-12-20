// Unlock (POST { key }) or lock (DELETE) editing on this device.
import { keyMatches, unlockCookie, lockCookie } from '../lib/auth.mjs';

export default async function handler(req, res) {
  if (req.method === 'DELETE') { res.setHeader('Set-Cookie', lockCookie()); return res.json({ editor: false }); }
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.EDIT_KEY) return res.status(503).json({ error: 'EDIT_KEY is not set in Vercel yet.' });
  await new Promise((r) => setTimeout(r, 600)); // slows down guessing
  if (!keyMatches(req.body?.key)) return res.status(403).json({ error: 'Wrong key' });
  res.setHeader('Set-Cookie', unlockCookie());
  res.json({ editor: true });
}
