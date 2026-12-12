// Sign-in for a private site.
// Today: fixed accounts from environment variables (APP_USER + APP_PASSWORD, and optional APP_USERS).
// Later: invitations can add accounts through addUser(), backed by a database, without changing the routes.
import crypto from 'node:crypto';

const env = process.env;
const SECRET = env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'); // set it so sign-ins survive a restart
const DAYS = 30;
const hash = s => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

// APP_USERS="name:password,name2:password2" (optional extra accounts)
const users = new Map();
if (env.APP_USER && env.APP_PASSWORD) users.set(env.APP_USER.toLowerCase(), { name: env.APP_USER, password: env.APP_PASSWORD, role: 'owner' });
for (const pair of String(env.APP_USERS || '').split(',')) {
  const i = pair.indexOf(':');
  if (i > 0) users.set(pair.slice(0, i).trim().toLowerCase(), { name: pair.slice(0, i).trim(), password: pair.slice(i + 1), role: 'member' });
}
export const authOn = () => users.size > 0;
export const addUser = (name, password, role = 'member') => users.set(name.toLowerCase(), { name, password, role });

export function checkLogin(name, password) {
  const u = users.get(String(name || '').trim().toLowerCase());
  const ok = u ? same(password || '', u.password) : (same(password || '', 'x'), false); // same timing either way
  return ok ? u : null;
}

const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
export function sessionCookie(u, secure) {
  const v = Buffer.from(JSON.stringify({ n: u.name, e: Date.now() + DAYS * 864e5 })).toString('base64url');
  return `df_session=${v}.${sign(v)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
export const clearCookie = secure => `df_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;

export function userOf(req) {
  const raw = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('df_session='))?.slice(11) || '';
  const [v, sig] = raw.split('.');
  if (!v || !sig || sig.length !== sign(v).length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(v)))) return null;
  try {
    const s = JSON.parse(Buffer.from(v, 'base64url').toString());
    const u = users.get(String(s.n).toLowerCase());
    return s.e > Date.now() && u ? u : null;
  } catch { return null; }
}

// Tries per address, so a password can't be guessed by brute force
const tries = new Map();
export function tooManyTries(ip) {
  const t = tries.get(ip); const now = Date.now();
  if (!t || now - t.since > 15 * 60e3) return false;
  return t.n >= 10;
}
export function failedTry(ip) {
  const t = tries.get(ip); const now = Date.now();
  if (!t || now - t.since > 15 * 60e3) tries.set(ip, { n: 1, since: now }); else t.n++;
  if (tries.size > 5000) tries.clear();
}
export const clearTries = ip => tries.delete(ip);
