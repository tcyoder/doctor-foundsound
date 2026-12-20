// Reads and writes the data files in the GitHub repo, so edits made on the
// website are saved as commits (with full history) and are visible at once.
// Needs GITHUB_TOKEN: a fine-grained token with "Contents: read and write"
// on this repo only. Without it, the site reads the files it was deployed with.
import fs from 'node:fs';
import path from 'node:path';

const REPO = process.env.GITHUB_REPO || 'tcyoder/doctor-foundsound';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const API = `https://api.github.com/repos/${REPO}/contents`;

const headers = (accept = 'application/vnd.github+json') => ({
  Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
  Accept: accept,
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'DoctorFoundsound',
});

export const canWrite = () => Boolean(process.env.GITHUB_TOKEN);

// Returns { doc, sha }. sha is null when read from the deployed copy.
export async function readFile(name) {
  if (!canWrite()) {
    const doc = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', name), 'utf8'));
    return { doc, sha: null };
  }
  const url = `${API}/data/${name}?ref=${BRANCH}`;
  // Raw content works for files of any size; the object form gives the sha.
  const [raw, meta] = await Promise.all([
    fetch(url, { headers: headers('application/vnd.github.raw+json'), cache: 'no-store' }),
    fetch(url, { headers: headers('application/vnd.github.object+json'), cache: 'no-store' }),
  ]);
  if (!raw.ok || !meta.ok) throw new Error(`GitHub read ${name}: ${raw.status}/${meta.status}`);
  return { doc: JSON.parse(await raw.text()), sha: (await meta.json()).sha };
}

// Read, change, save. Retries if something else (like the monthly job) saved first.
export async function updateFile(name, change, message) {
  if (!canWrite()) throw Object.assign(new Error('Saving is not set up yet (GITHUB_TOKEN is missing in Vercel).'), { status: 503 });
  for (let attempt = 0; attempt < 4; attempt++) {
    const { doc, sha } = await readFile(name);
    const result = await change(doc);
    doc.updated = new Date().toISOString();
    const res = await fetch(`${API}/data/${name}`, {
      method: 'PUT',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, branch: BRANCH, sha, content: Buffer.from(JSON.stringify(doc, null, 1)).toString('base64') }),
    });
    if (res.ok) return result;
    if (res.status !== 409 && res.status !== 422) throw new Error(`GitHub save ${name}: ${res.status} ${await res.text()}`);
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
  }
  throw new Error('GitHub kept changing underneath us; try again.');
}

// Binary files (cover photos) kept under data/covers/.
export async function readRaw(repoPath) {
  const res = await fetch(`${API}/${repoPath}?ref=${BRANCH}`, { headers: headers('application/vnd.github.raw+json') });
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}
export async function writeRaw(repoPath, base64, message) {
  if (!canWrite()) throw Object.assign(new Error('Saving is not set up yet (GITHUB_TOKEN is missing in Vercel).'), { status: 503 });
  const meta = await fetch(`${API}/${repoPath}?ref=${BRANCH}`, { headers: headers('application/vnd.github.object+json') });
  const sha = meta.ok ? (await meta.json()).sha : undefined;
  const res = await fetch(`${API}/${repoPath}`, {
    method: 'PUT',
    headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, branch: BRANCH, content: base64, ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) throw new Error(`GitHub save ${repoPath}: ${res.status}`);
}
