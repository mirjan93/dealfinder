import express from 'express';
import { SOURCES, DEFAULT_SOURCES, fetchSource, summarize } from './lib/sources.js';
import { aiReady, flagMismatches, aiSearch, makeLabel } from './lib/ai.js';
import { DEMO } from './lib/demo.js';

const app = express();
const PORT = process.env.PORT || 3000;
const SERP = process.env.SERPAPI_KEY || '';
const FB_LOCATION = process.env.FB_LOCATION || 'New York, New York, United States';
const { APP_USER = 'mirjan', APP_PASSWORD = '' } = process.env;

// Private site: a username and password prompt in front of everything
app.use((req, res, next) => {
  if (!APP_PASSWORD || req.path === '/healthz') return next();
  const [type, val] = (req.headers.authorization || '').split(' ');
  const [u, ...p] = type === 'Basic' ? Buffer.from(val || '', 'base64').toString().split(':') : [];
  if (u === APP_USER && p.join(':') === APP_PASSWORD) return next();
  res.set('WWW-Authenticate', 'Basic realm="Dealfinder"').status(401).send('Sign in required');
});
app.use(express.json({ limit: '25mb' }));
app.use(express.static('public'));
app.get('/healthz', (_, res) => res.send('ok'));

// Same search within 12 hours reuses the saved result, so it costs no SerpApi searches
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

app.get('/api/status', async (_, res) => {
  let searchesLeft = null;
  if (SERP) {
    try {
      const r = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(SERP)}`, { signal: AbortSignal.timeout(10000) });
      const j = await r.json();
      searchesLeft = j.total_searches_left ?? j.plan_searches_left ?? null;
    } catch {}
  }
  res.json({ live: !!SERP, ai: aiReady(), searchesLeft, sources: Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, s.label])), defaultSources: DEFAULT_SOURCES });
});

app.post('/api/search', async (req, res) => {
  const q = String(req.body.q || '').trim().slice(0, 200);
  const condition = String(req.body.condition || '').slice(0, 60);
  const wanted = (Array.isArray(req.body.sources) ? req.body.sources : DEFAULT_SOURCES).filter(s => SOURCES[s]);
  if (!q) return res.status(400).json({ error: 'Type what you are looking for.' });
  try {
    const out = await cached(`s|${q.toLowerCase()}|${condition}|${[...wanted].sort()}`, async () => {
      let items = [], errors = [], demo = false;
      if (!SERP) { items = DEMO.map(x => ({ ...x })); demo = true; }
      else {
        const results = await Promise.allSettled(wanted.map(id => fetchSource(id, q, { serpKey: SERP, fbLocation: FB_LOCATION })));
        results.forEach((r, i) => r.status === 'fulfilled' ? items.push(...r.value) : errors.push(`${SOURCES[wanted[i]].label}: ${r.reason.message}`));
      }
      let product = q;
      if (aiReady() && items.length) {
        try {
          const f = await flagMismatches(q, condition, items);
          product = f.product || q;
          for (const x of f.items || []) if (items[x.i]) { items[x.i].match = x.match; items[x.i].flag = x.match ? '' : x.reason; }
        } catch (e) { errors.push(`Mismatch check: ${e.message}`); }
      }
      return { product, items, stats: summarize(items), errors, demo, flagged: aiReady() };
    });
    res.json(out);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/ai-search', async (req, res) => {
  if (!aiReady()) return res.status(400).json({ error: 'AI search needs ANTHROPIC_API_KEY in the server settings.' });
  const q = String(req.body.q || '').trim().slice(0, 200);
  if (!q) return res.status(400).json({ error: 'Type what you are looking for.' });
  try {
    res.json(await cached(`a|${q.toLowerCase()}|${req.body.condition || ''}`, () => aiSearch(q, String(req.body.condition || ''), Number(req.body.price) || 0)));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/label', async (req, res) => {
  if (!aiReady()) return res.status(400).json({ error: 'The label maker needs ANTHROPIC_API_KEY in the server settings.' });
  try {
    const b = req.body;
    res.json(await makeLabel({ text: String(b.text || '').slice(0, 2000), condition: String(b.condition || ''), price: Number(b.price) || 0, notes: String(b.notes || '').slice(0, 500), images: b.images }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.listen(PORT, () => console.log(`Dealfinder on http://localhost:${PORT} (live listings: ${SERP ? 'on' : 'demo data'}, AI: ${aiReady() ? 'on' : 'off'})`));
