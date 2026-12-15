// Saved checks, kept as plain JSON files so they are easy to back up (copy the data folder).
// Layout: DATA_DIR/u/<account>/checks/<id>.json and DATA_DIR/u/<account>/files/<fileId>
// Every account only ever sees its own folder.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(process.env.DATA_DIR || 'data');
export const dataDir = () => ROOT;

// Folder name for an account. Names with other characters get a short hash, so "a.b" and "ab" never share a folder.
const slug = name => {
  const n = String(name || 'local').toLowerCase();
  const s = n.replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  return s === n ? s : (s || 'u') + '-' + crypto.createHash('sha256').update(n).digest('hex').slice(0, 10);
};
const userDir = user => path.join(ROOT, 'u', slug(user));
const checksDir = user => path.join(userDir(user), 'checks');
const filesDir = user => path.join(userDir(user), 'files');
const ID = /^c_[a-z0-9]{12}$/;
const FID = /^f_[a-z0-9]{16}\.(jpg|png|webp|gif|pdf|xlsx|csv|txt)$/;
export const newId = () => 'c_' + crypto.randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(12, '0').slice(0, 12);
const newFileId = ext => 'f_' + crypto.randomBytes(12).toString('hex').slice(0, 16) + '.' + ext;

// Write to a temp file, then rename, so a crash never leaves half a file
function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, file);
}

const cache = new Map(); // account -> Map(id -> check)
function load(user) {
  const key = slug(user);
  if (cache.has(key)) return cache.get(key);
  const m = new Map();
  let names = [];
  try { names = fs.readdirSync(checksDir(user)); } catch {}
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    try {
      const c = JSON.parse(fs.readFileSync(path.join(checksDir(user), n), 'utf8'));
      if (ID.test(c.id)) m.set(c.id, c);
    } catch {}
  }
  cache.set(key, m);
  return m;
}

export function getCheck(user, id) {
  if (!ID.test(String(id))) return null;
  return load(user).get(id) || null;
}
export function saveCheck(user, check) {
  check.updatedAt = new Date().toISOString();
  load(user).set(check.id, check);
  writeJson(path.join(checksDir(user), check.id + '.json'), check);
  return check;
}
export function allChecks(user) {
  return [...load(user).values()].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
export function removeCheck(user, id) {
  if (!ID.test(String(id))) return;
  load(user).delete(id);
  try { fs.unlinkSync(path.join(checksDir(user), id + '.json')); } catch {}
}

// A check left "working" when the server stopped can never finish: say so instead of spinning forever
export function markInterrupted(user) {
  for (const c of load(user).values()) {
    let changed = false;
    if (c.status === 'working') { c.status = 'error'; c.error = 'The server restarted while this check was running. Send it again.'; changed = true; }
    for (const t of c.turns || []) if (t.brain?.status === 'working') { t.brain.status = 'error'; t.brain.error = 'The server restarted before this answer was ready. Ask again.'; changed = true; }
    if (changed) saveCheck(user, c);
  }
}
export function accounts() {
  try { return fs.readdirSync(path.join(ROOT, 'u')); } catch { return []; }
}

// Uploaded files
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'text/csv': 'csv', 'text/plain': 'txt' };
export const TYPES = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8', txt: 'text/plain; charset=utf-8'
};
export const extOf = mime => EXT[mime] || '';
export function saveFile(user, buf, mime) {
  const ext = extOf(mime);
  if (!ext) throw new Error('This file type is not supported.');
  const id = newFileId(ext);
  fs.mkdirSync(filesDir(user), { recursive: true });
  fs.writeFileSync(path.join(filesDir(user), id), buf);
  return id;
}
export function filePath(user, id) {
  if (!FID.test(String(id))) return null;
  const p = path.join(filesDir(user), id);
  return fs.existsSync(p) ? p : null;
}
export function readFile(user, id) {
  const p = filePath(user, id);
  return p ? fs.readFileSync(p) : null;
}
