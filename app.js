import express from 'express';
import fs from 'node:fs';
import { fetchSource } from './lib/sources.js';
import { aiReady, quickCheck, followUp, fillTotals, pickConfig, MODEL } from './lib/brain.js';
import { deepItem, applyDeep, SEARCHES_PER_ITEM } from './lib/deep.js';
import { storeUploads, aiParts } from './lib/files.js';
import { getCheck, saveCheck, allChecks, newId, filePath, TYPES, markInterrupted, accounts } from './lib/store.js';
import { authOn, checkLogin, sessionCookie, clearCookie, userOf, tooManyTries, failedTry, clearTries } from './lib/auth.js';

export const app = express();
export { aiReady, MODEL, SERP, authOn };
const env = process.env;
const SERP = env.SERPAPI_KEY || '';
const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);

// Per account, per day
const LIMITS = { checks: int(env.LIMIT_CHECKS, 60), deep: int(env.LIMIT_DEEP, 30) };
// Whole site, per day, so a bill can never run away. Counts paid calls only.
const DAILY = { serp: int(env.SERP_DAILY_LIMIT, 90), openai: int(env.OPENAI_DAILY_LIMIT, 200) };

app.set('trust proxy', int(env.TRUST_PROXY, 1)); // behind Render or Apache: one proxy in front
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
  next();
});
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.get('/healthz', (_, res) => res.send('ok'));

// Private site: everything needs a sign-in, except the sign-in page and the files it uses
const OPEN = new Set(['/login', '/login.html', '/app.css', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/manifest.json', '/sw.js', '/healthz']);
app.get('/login', (req, res) => userOf(req) ? res.redirect('/') : res.sendFile('login.html', { root: 'public' }));
app.post('/login', (req, res) => {
  if (tooManyTries(req.ip)) return res.redirect('/login?e=wait');
  const u = checkLogin(req.body.username, req.body.password);
  if (!u) { failedTry(req.ip); return res.redirect('/login?e=1'); }
  clearTries(req.ip);
  res.set('Set-Cookie', sessionCookie(u, req.secure)).redirect('/');
});
app.post('/logout', (req, res) => res.set('Set-Cookie', clearCookie(req.secure)).redirect('/login'));
// Online with no accounts set would leave the site (and the API keys) open to anyone: refuse instead
const LOCKED = () => !authOn() && (env.RENDER || env.NODE_ENV === 'production') && env.ALLOW_NO_SIGN_IN !== 'yes';
app.use((req, res, next) => {
  if (LOCKED()) return res.status(503).type('text').send('Ndoshta is locked: set APP_USER and APP_PASSWORD in the server settings, then restart it.');
  if (!authOn()) { req.user = { name: 'local' }; return next(); }
  if (OPEN.has(req.path)) return next();
  req.user = userOf(req);
  if (req.user) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Please sign in again.' });
  res.redirect('/login');
});

app.use(express.json({ limit: '60mb' }));
app.use(express.static('public', { setHeaders: res => res.set('Cache-Control', 'no-cache') }));
const user = req => req.user.name;

// Counters reset at midnight UTC
let day = '', perAccount = new Map(), usedToday = { serp: 0, openai: 0 };
const today = () => {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== day) { day = d; perAccount = new Map(); usedToday = { serp: 0, openai: 0 }; }
};
const left = (req, kind) => { today(); return LIMITS[kind] - (perAccount.get(`${user(req)}|${kind}`) || 0); };
const count = (req, kind, n = 1) => { const k = `${user(req)}|${kind}`; perAccount.set(k, (perAccount.get(k) || 0) + n); };
const budget = (what, n = 1) => { today(); if (usedToday[what] + n > DAILY[what]) return false; usedToday[what] += n; return true; };
const fail = (res, status, error) => res.status(status).json({ error });

// Plain-language errors for what usually goes wrong with OpenAI and SerpApi
function friendly(e) {
  const s = e?.status, m = String(e?.message || e || '');
  if (s === 401) return 'The OpenAI key was refused. Check OPENAI_API_KEY in the server settings.';
  if (s === 429 || /quota|billing/i.test(m)) return 'OpenAI said no for now: either too many requests or the credit ran out. Try again in a minute, or check your OpenAI billing.';
  if (s === 404 && /model/i.test(m)) return `The AI model “${MODEL}” isn't available on this OpenAI account. Set OPENAI_MODEL to a model you can use.`;
  if (/timed? ?out|timeout|abort/i.test(m)) return 'The check took too long. Try again, or send fewer files at once.';
  return m.slice(0, 300) || 'Something went wrong. Try again.';
}

// What the side menu lists: one row per deal, so a batch of 11 screenshots gives 11 rows
const firstWords = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60);
function entries(c) {
  const deals = c.status === 'done' ? (c.answer?.deals || []) : [];
  const files = c.input?.files || [];
  const imgOf = nums => { for (const n of nums || []) { const f = files[n - 1]; if (f?.kind === 'image' && f.id) return f.id; } return null; };
  const firstImg = files.find(f => f.kind === 'image' && f.id)?.id || null;
  const meta = k => c.entries?.[k] || {};
  const row = (k, d, extra) => ({
    id: c.id, k, at: c.createdAt, status: c.status, name: meta(k).title || extra.name, pinned: !!meta(k).pinned, note: meta(k).note || '', hidden: !!meta(k).hidden,
    level: d?.level || null, offer: d?.offerUpTo ?? null, offerRange: d?.range ? [d.range.offerLo, d.range.offerHi] : null, approx: !(d?.items || []).every(i => i.deep), thumb: imgOf(d?.files) || extra.thumb || null, ...extra.more
  });
  if (deals.length <= 1) {
    const d = deals[0];
    const name = d?.name || firstWords(c.input?.text) || (files.length ? `${files.length} file${files.length > 1 ? 's' : ''}` : 'Check');
    return [row('m', d, { name, thumb: firstImg, more: { of: deals.length } })];
  }
  return deals.map((d, i) => row('d' + i, d, { name: d.name, thumb: null, more: { deal: i, of: deals.length, letter: d.letter } }));
}

app.get('/api/status', async (req, res) => {
  res.json({
    ai: aiReady(), live: !!SERP, user: authOn() ? user(req) : null, signIn: authOn(),
    searchesPerItem: SEARCHES_PER_ITEM, searchesLeft: await serpLeft(), left: { checks: Math.max(0, left(req, 'checks')), deep: Math.max(0, left(req, 'deep')) }
  });
});
let serpCache = { n: null, t: 0 };
async function serpLeft() {
  if (!SERP || Date.now() - serpCache.t < 10 * 60e3) return serpCache.n;
  serpCache.t = Date.now();
  try {
    const r = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(SERP)}`, { signal: AbortSignal.timeout(10000) });
    const j = await r.json();
    serpCache.n = j.total_searches_left ?? j.plan_searches_left ?? null;
  } catch {}
  return serpCache.n;
}

app.get('/api/checks', (req, res) => {
  const rows = allChecks(user(req)).flatMap(entries).filter(e => !e.hidden);
  res.json({ entries: rows, total: rows.length });
});
app.get('/api/checks/:id', (req, res) => {
  const c = getCheck(user(req), req.params.id);
  if (!c) return fail(res, 404, 'This check no longer exists.');
  res.json(c);
});

const cleanText = v => String(v || '').replace(/\u0000/g, '').trim().slice(0, 8000);
// Changes a check on disk from its latest copy, so a rename or pin made meanwhile isn't lost
function update(who, id, fn) {
  const f = getCheck(who, id);
  if (!f) return null;
  fn(f);
  saveCheck(who, f);
  return f;
}
// Saves the Brain's steps while it works (at most about once a second), so the screen can list them
function stepSaver(who, id, set) {
  let pending = null, timer = null;
  const flush = () => { timer = null; const s = pending; pending = null; if (s) update(who, id, f => set(f, s)); };
  const save = steps => { pending = steps; if (!timer) timer = setTimeout(flush, 900); };
  save.stop = () => { clearTimeout(timer); timer = null; pending = null; };
  return save;
}
async function runQuick(who, c) {
  const onSteps = stepSaver(who, c.id, (f, s) => { if (f.status === 'working') f.steps = s; });
  let answer = null, error = '';
  try {
    const parts = await aiParts(who, c.input.files);
    answer = await quickCheck({ text: c.input.text, files: c.input.files, parts, onSteps });
  } catch (e) { error = friendly(e); console.error('quick check failed:', e?.status || '', e?.message); }
  onSteps.stop();
  update(who, c.id, f => {
    if (answer) { f.answer = answer; f.status = 'done'; f.steps = answer.steps || f.steps || []; } else { f.status = 'error'; f.error = error; }
  });
}
function startCheck(req, res, input, refreshedFrom = null) {
  if (left(req, 'checks') <= 0) return fail(res, 429, `You've reached today's limit of ${LIMITS.checks} checks. It resets at midnight UTC.`);
  if (aiReady() && !budget('openai')) return fail(res, 429, 'The site has reached its daily AI limit. Try again tomorrow.');
  count(req, 'checks');
  const now = new Date().toISOString();
  const c = { id: newId(), createdAt: now, status: 'working', error: '', input, answer: null, turns: [], entries: {}, refreshedFrom };
  saveCheck(user(req), c);
  runQuick(user(req), c);
  res.status(201).json(c);
}
app.post('/api/checks', (req, res) => {
  const text = cleanText(req.body.text);
  let files;
  try { files = storeUploads(user(req), req.body.files); } catch (e) { return fail(res, e.status || 400, e.message); }
  if (!text && !files.some(f => f.id)) return fail(res, 400, 'Type a question, or add a photo or file.');
  startCheck(req, res, { text, files });
});
app.post('/api/checks/:id/refresh', (req, res) => {
  const old = getCheck(user(req), req.params.id);
  if (!old) return fail(res, 404, 'This check no longer exists.');
  startCheck(req, res, { text: old.input.text, files: old.input.files }, old.id);
});

// Rename, pin, note, delete (hidden, so Undo can bring it back) for one row of the side menu
app.patch('/api/checks/:id/entries/:k', (req, res) => {
  const c = getCheck(user(req), req.params.id);
  if (!c || !/^(m|d\d{1,2})$/.test(req.params.k)) return fail(res, 404, 'This check no longer exists.');
  const e = (c.entries ||= {})[req.params.k] ||= {};
  const b = req.body || {};
  if ('title' in b) e.title = String(b.title || '').trim().slice(0, 120);
  if ('pinned' in b) e.pinned = !!b.pinned;
  if ('note' in b) e.note = String(b.note || '').slice(0, 2000);
  if ('hidden' in b) e.hidden = !!b.hidden;
  saveCheck(user(req), c);
  res.json(c);
});

// A follow-up inside the same check
async function runFollow(who, c, t) {
  const ti = c.turns.indexOf(t);
  const onSteps = stepSaver(who, c.id, (f, s) => { const x = f.turns[ti]; if (x?.brain.status === 'working') x.brain.steps = s; });
  let answer = null, error = '';
  try {
    const before = c.input.files.length + c.turns.slice(0, -1).reduce((a, x) => a + (x.you.files?.length || 0), 0);
    const parts = await aiParts(who, t.you.files, before + 1);
    answer = await followUp({ check: c, text: t.you.text, files: t.you.files, parts, onSteps });
  } catch (e) { error = friendly(e); console.error('follow-up failed:', e?.status || '', e?.message); }
  onSteps.stop();
  update(who, c.id, f => {
    const x = f.turns[ti]; if (!x) return;
    if (answer) { x.brain.answer = answer; x.brain.status = 'done'; x.brain.steps = answer.steps || x.brain.steps || []; } else { x.brain.status = 'error'; x.brain.error = error; }
  });
}
app.post('/api/checks/:id/ask', (req, res) => {
  const c = getCheck(user(req), req.params.id);
  if (!c) return fail(res, 404, 'This check no longer exists.');
  if (c.status === 'working' || c.turns.some(t => t.brain.status === 'working')) return fail(res, 409, 'Wait for the answer that is still coming.');
  const text = cleanText(req.body.text);
  let files;
  try { files = storeUploads(user(req), req.body.files); } catch (e) { return fail(res, e.status || 400, e.message); }
  if (!text && !files.some(f => f.id)) return fail(res, 400, 'Type a question, or add a photo or file.');
  if (left(req, 'checks') <= 0) return fail(res, 429, `You've reached today's limit of ${LIMITS.checks} questions. It resets at midnight UTC.`);
  if (aiReady() && !budget('openai')) return fail(res, 429, 'The site has reached its daily AI limit. Try again tomorrow.');
  count(req, 'checks');
  const t = { at: new Date().toISOString(), you: { text, files }, brain: { status: 'working', answer: null, error: '' } };
  c.turns.push(t);
  saveCheck(user(req), c);
  runFollow(user(req), c, t);
  res.status(201).json(c);
});

// Picking a configuration re-prices from the table that's already there: no web search, no cost
app.post('/api/checks/:id/pick', (req, res) => {
  const who = user(req);
  const c = getCheck(who, req.params.id);
  if (!c) return fail(res, 404, 'This check no longer exists.');
  const turn = req.body.turn == null ? null : c.turns[int(req.body.turn, -1)];
  const deal = (turn ? turn.brain.answer?.deals : c.answer?.deals)?.[int(req.body.deal, -1)];
  if (!deal || !pickConfig(deal, int(req.body.item, -1), int(req.body.config, -1))) return fail(res, 404, 'That configuration is not in this check.');
  saveCheck(who, c);
  res.json(c);
});

// Deep check of one item. The screen calls it once per item, so it can show progress and stop.
const deepCache = new Map();
app.post('/api/checks/:id/deep', async (req, res) => {
  const who = user(req);
  const c = getCheck(who, req.params.id);
  if (!c) return fail(res, 404, 'This check no longer exists.');
  const turn = req.body.turn == null ? null : c.turns[int(req.body.turn, -1)];
  const deals = turn ? turn.brain.answer?.deals : c.answer?.deals;
  const deal = deals?.[int(req.body.deal, -1)];
  const item = deal?.items?.[int(req.body.item, -1)];
  if (!item) return fail(res, 404, 'That item is not in this check.');
  if (item.deep && !req.body.again) return res.json(c);
  const key = (item.search || item.name).toLowerCase();
  let d = deepCache.get(key);
  if (!d || Date.now() - d.t > 12 * 3600e3) {
    if (left(req, 'deep') <= 0) return fail(res, 429, `You've reached today's limit of ${LIMITS.deep} deep checks. It resets at midnight UTC.`);
    if (SERP && !budget('serp', SEARCHES_PER_ITEM)) return fail(res, 429, 'The site has reached its daily limit of SerpApi searches. Try again tomorrow, or raise SERP_DAILY_LIMIT.');
    count(req, 'deep');
    try {
      d = { t: Date.now(), v: await deepItem(item, { serpKey: SERP, serp: fetchSource }) };
      if (!d.v.demo) deepCache.set(key, d);
      if (deepCache.size > 300) deepCache.delete(deepCache.keys().next().value);
    } catch (e) { return fail(res, 500, friendly(e)); }
  }
  const fresh = getCheck(who, c.id); // the check may have changed while we searched
  const fDeals = turn ? fresh.turns[int(req.body.turn, -1)].brain.answer.deals : fresh.answer.deals;
  const fDeal = fDeals[int(req.body.deal, -1)];
  applyDeep(fDeal.items[int(req.body.item, -1)], d.v);
  fillTotals(fDeal, true);
  saveCheck(who, fresh);
  res.json(fresh);
});

app.get('/api/files/:fid', (req, res) => {
  const p = filePath(user(req), req.params.fid);
  if (!p) return res.status(404).end();
  const ext = req.params.fid.split('.').pop();
  res.set({ 'Content-Type': TYPES[ext], 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" });
  if (!['jpg', 'png', 'webp', 'gif', 'pdf'].includes(ext)) res.set('Content-Disposition', 'attachment');
  fs.createReadStream(p).pipe(res);
});

app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') return fail(res, 413, 'The files are too big to send at once. Send fewer.');
  if (err?.type === 'entity.parse.failed') return fail(res, 400, 'That request could not be read.');
  console.error(err);
  fail(res, 500, 'Something went wrong. Try again.');
});

// A check that was running when the server stopped can't finish
for (const a of accounts()) markInterrupted(a);

