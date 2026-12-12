import express from 'express';
import { SOURCES, DEFAULT_SOURCES, fetchSource, summarize } from './lib/sources.js';
import { aiReady, flagMismatches, aiSearch, makeLabel, photoCheck } from './lib/ai.js';
import { DEMO } from './lib/demo.js';
import { authOn, checkLogin, sessionCookie, clearCookie, userOf, tooManyTries, failedTry, clearTries } from './lib/auth.js';

const app = express();
const env = process.env;
const PORT = env.PORT || 3000;
const SERP = env.SERPAPI_KEY || '';
const FB_LOCATION = env.FB_LOCATION || 'New York, New York, United States';
const FB_LOCATION_EU = env.FB_LOCATION_EU || 'Berlin, Germany';
const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);

// Per account, per day
const LIMITS = {
  search: int(env.LIMIT_SEARCH, 60),
  ai: int(env.LIMIT_AI, 30),
  photo: int(env.LIMIT_PHOTO, 30),
  label: int(env.LIMIT_LABEL, 40)
};
// Whole site, per day, so the bills can never run away. Counts paid calls, not saved results.
const DAILY = { serp: int(env.SERP_DAILY_LIMIT, 30), openai: int(env.OPENAI_DAILY_LIMIT, 200) };

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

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
app.use((req, res, next) => {
  if (!authOn() || OPEN.has(req.path)) return next();
  req.user = userOf(req);
  if (req.user) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Please sign in again.' });
  res.redirect('/login');
});

app.use(express.json({ limit: '30mb' }));
app.use(express.static('public'));
app.get('/healthz', (_, res) => res.send('ok'));

// Counters reset at midnight UTC
let day = '', perVisitor = new Map(), usedToday = { serp: 0, openai: 0 };
const today = () => {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== day) { day = d; perVisitor = new Map(); usedToday = { serp: 0, openai: 0 }; }
};
const who = req => req.user?.name || req.ip;
const visitorLeft = (req, kind) => { today(); return LIMITS[kind] - (perVisitor.get(`${who(req)}|${kind}`) || 0); };
const countVisitor = (req, kind) => { const k = `${who(req)}|${kind}`; perVisitor.set(k, (perVisitor.get(k) || 0) + 1); };
const limit = kind => (req, res, next) => {
  if (visitorLeft(req, kind) <= 0) return res.status(429).json({ error: `You've reached today's limit for this tool on your account (${LIMITS[kind]} a day). It resets at midnight UTC.` });
  next();
};
const budget = (what, n = 1) => { today(); if (usedToday[what] + n > DAILY[what]) return false; usedToday[what] += n; return true; };
const busy = 'The site has reached its daily limit for this tool. Try again tomorrow.';

// Same search within 12 hours reuses the saved result: no SerpApi or OpenAI cost
const cache = new Map();
const TTL = 12 * 3600 * 1000;
const cached = async (key, fn) => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return { ...hit.v, cached: true };
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return v;
};
const fromCache = key => { const hit = cache.get(key); return hit && Date.now() - hit.t < TTL ? { ...hit.v, cached: true } : null; };
const marketOf = b => (b.market === 'eu' ? 'eu' : 'us');

let serpLeft = null, serpChecked = 0;
app.get('/api/status', async (req, res) => {
  if (SERP && Date.now() - serpChecked > 10 * 60 * 1000) {
    serpChecked = Date.now();
    try {
      const r = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(SERP)}`, { signal: AbortSignal.timeout(10000) });
      const j = await r.json();
      serpLeft = j.total_searches_left ?? j.plan_searches_left ?? null;
    } catch {}
  }
  const left = Object.fromEntries(Object.keys(LIMITS).map(k => [k, Math.max(0, visitorLeft(req, k))]));
  res.json({
    live: !!SERP, ai: aiReady(), user: req.user?.name || null, signIn: authOn(), searchesLeft: serpLeft, left,
    sources: Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, { label: s.label, usOnly: !!s.usOnly }])), defaultSources: DEFAULT_SOURCES
  });
});

app.post('/api/search', async (req, res) => {
  const q = String(req.body.q || '').trim().slice(0, 200);
  const condition = String(req.body.condition || '').slice(0, 60);
  const market = marketOf(req.body);
  const wanted = (Array.isArray(req.body.sources) ? req.body.sources : DEFAULT_SOURCES)
    .filter(s => SOURCES[s] && !(market === 'eu' && SOURCES[s].usOnly)).slice(0, 5);
  if (!q) return res.status(400).json({ error: 'Type what you are looking for.' });
  if (!wanted.length) return res.status(400).json({ error: 'Pick at least one site to search.' });
  const key = `s|${market}|${q.toLowerCase()}|${condition}|${[...wanted].sort()}`;
  const hit = fromCache(key);
  if (hit) return res.json(hit);
  if (SERP && visitorLeft(req, 'search') <= 0) return res.status(429).json({ error: `You've reached today's limit of ${LIMITS.search} live searches. It resets at midnight UTC.` });
  try {
    const out = await cached(key, async () => {
      let items = [], errors = [], demo = false;
      if (!SERP) { items = DEMO.map(x => ({ ...x })); demo = true; }
      else {
        if (!budget('serp', wanted.length)) throw Object.assign(new Error(busy), { status: 429 });
        countVisitor(req, 'search');
        const results = await Promise.allSettled(wanted.map(id => fetchSource(id, q, { serpKey: SERP, fbLocation: FB_LOCATION, fbLocationEu: FB_LOCATION_EU, market })));
        results.forEach((r, i) => r.status === 'fulfilled' ? items.push(...r.value) : errors.push(`${SOURCES[wanted[i]].label}: ${r.reason.message}`));
      }
      let product = q;
      if (aiReady() && items.length && budget('openai')) {
        try {
          const f = await flagMismatches(q, condition, items, market);
          product = f.product || q;
          for (const x of f.items || []) if (items[x.i]) { items[x.i].match = x.match; items[x.i].flag = x.match ? '' : x.reason; }
        } catch (e) { errors.push(`Mismatch check: ${e.message}`); }
      }
      return { product, items, stats: summarize(items), errors, demo, flagged: aiReady(), market, currency: demo || market !== 'eu' ? 'USD' : 'EUR' };
    });
    res.json(out);
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// Runs one OpenAI tool with the visitor limit, the daily budget and (optionally) the cache
const aiTool = (kind, run, keyOf) => [limit(kind), async (req, res) => {
  if (!aiReady()) return res.status(400).json({ error: 'This needs OPENAI_API_KEY in the server settings.' });
  try {
    const key = keyOf?.(req.body);
    const hit = key && fromCache(key);
    if (hit) return res.json(hit);
    if (!budget('openai')) return res.status(429).json({ error: busy });
    countVisitor(req, kind);
    res.json(key ? await cached(key, () => run(req.body)) : await run(req.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
}];

const textOf = (v, n) => String(v || '').trim().slice(0, n);
const needQ = (req, res, next) => textOf(req.body.q, 200) ? next() : res.status(400).json({ error: 'Type what you are looking for.' });
app.post('/api/ai-search', needQ, ...aiTool('ai',
  b => aiSearch(textOf(b.q, 200), textOf(b.condition, 60), Number(b.price) || 0, marketOf(b)),
  b => textOf(b.q, 200) && `a|${marketOf(b)}|${textOf(b.q, 200).toLowerCase()}|${textOf(b.condition, 60)}`));
app.post('/api/photo', ...aiTool('photo',
  b => photoCheck({ images: Array.isArray(b.images) ? b.images : [], notes: textOf(b.notes, 500), market: marketOf(b) })));
app.post('/api/label', ...aiTool('label',
  b => makeLabel({ text: textOf(b.text, 2000), condition: textOf(b.condition, 60), price: Number(b.price) || 0, notes: textOf(b.notes, 500), images: Array.isArray(b.images) ? b.images : [], market: marketOf(b) })));

app.listen(PORT, () => console.log(`ndoshta on http://localhost:${PORT} (live listings: ${SERP ? 'on' : 'demo data'}, AI: ${aiReady() ? 'on' : 'off'}, sign-in: ${authOn() ? 'on' : 'OFF, set APP_USER and APP_PASSWORD'})`));
