// Editing is unlocked once per device with EDIT_KEY (set in Vercel).
// The device keeps a long-lived cookie, so there is no password to remember.
import crypto from 'node:crypto';

const COOKIE = 'df_lab';
const token = () => crypto.createHmac('sha256', process.env.EDIT_KEY || '').update('vinyl-boy-labs').digest('hex');

export function isEditor(req) {
  if (!process.env.EDIT_KEY) return false;
  // Shortcuts send the key in a header instead of a cookie.
  if (req.headers['x-lab-key'] && keyMatches(String(req.headers['x-lab-key']))) return true;
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]+)`));
  if (!m) return false;
  const a = Buffer.from(m[1]), b = Buffer.from(token());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function keyMatches(key) {
  const want = process.env.EDIT_KEY;
  if (!want || typeof key !== 'string') return false;
  const a = crypto.createHash('sha256').update(key.trim()).digest();
  const b = crypto.createHash('sha256').update(want.trim()).digest();
  return crypto.timingSafeEqual(a, b);
}

export const unlockCookie = () => `${COOKIE}=${token()}; Path=/; Max-Age=315360000; HttpOnly; Secure; SameSite=Lax`;
export const lockCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export function requireEditor(req, res) {
  if (isEditor(req)) return true;
  res.status(401).json({ error: 'Lab access required' });
  return false;
}
