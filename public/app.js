{
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n, cls = '') => `<svg class="i ${cls}"><use href="#i-${n}"/></svg>`;
const num = v => { const n = parseFloat(String(v || '').replace(/[^0-9.]/g, '')); return isNaN(n) ? null : n; };
const safeUrl = u => (typeof u === 'string' && u.startsWith('https://')) ? u : '';
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} } };
const LEVELS = [[0.75, 'Excellent deal', 'Sells fast'], [0.9, 'Good deal', 'Competitive'], [1.05, 'Fair price', 'At market'], [1.2, 'A bit high', 'Slow sale'], [Infinity, 'Overpriced', 'Too high']];
const TONE = ['good', 'good', '', 'warn', 'bad'], TONE_I = ['check', 'check', 'info', 'alert', 'alert'];

let S = { view: 'search', mode: 'live', market: store.get('df_market', 'us'), side: store.get('df_side', 'buy'), filter: 'all', hide: store.get('df_hide', false), data: null, ai: null, status: null };
const cur = () => (S.market === 'eu' ? 'EUR' : 'USD');
const money = (n, c = cur()) => (n == null || !isFinite(n)) ? '–' : new Intl.NumberFormat(c === 'EUR' ? 'de-DE' : 'en-US', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(n);
const api = async (path, body) => {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({ error: 'The server did not answer. Try again in a moment.' }));
  if (r.status === 401) { location.href = '/login'; throw new Error('Please sign in again.'); }
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
};
const seg = (el, val, cb) => el.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === val); b.setAttribute('aria-pressed', b.dataset.v === val); b.onclick = () => cb(b.dataset.v); });
const busy = (b, on, label) => { b.disabled = on; const s = b.querySelector('span'); if (on) { b.dataset.html = b.innerHTML; b.innerHTML = `<span class="spin"></span><span>${esc(label)}</span>`; } else if (b.dataset.html) b.innerHTML = b.dataset.html; };
const empty = (ic, title, text, err) => `<div class="empty${err ? ' err' : ''}"><span class="empty-i">${icon(ic, 'lg')}</span><div><b>${esc(title)}</b><div class="soft">${esc(text)}</div></div></div>`;
const tag = (ic, text, tone = '') => `<span class="tg ${tone}">${icon(ic)}${esc(text)}</span>`;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

/* ---------- views ---------- */
function go(view) {
  S.view = view;
  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === view));
  ['search', 'photo', 'label'].forEach(v => $('#v-' + v).hidden = v !== view);
  window.scrollTo({ top: 0 });
}
$$('.tab').forEach(t => t.onclick = () => go(t.dataset.view));

/* ---------- status, market, sources ---------- */
async function loadStatus() {
  try {
    S.status = await api('/api/status');
    const st = S.status, el = $('#status');
    el.classList.toggle('demo', !st.live);
    $('#left').textContent = !st.live ? 'Demo data' : st.searchesLeft != null ? `${st.searchesLeft} searches left` : 'Live';
    el.title = st.live ? 'SerpApi searches left this month' : 'Add the SerpApi key to search live';
    $('#user').hidden = !st.user; $('#uname').textContent = st.user || '';
    renderSources();
    const n = [];
    if (!st.live) n.push('Live listings show sample data until the SerpApi key is added in the server settings.');
    if (!st.ai) n.push('AI search, Photo check and the Label maker turn on when the OpenAI key is added.');
    $('#notice').hidden = !n.length; $('#notice-t').textContent = n.join(' ');
  } catch (e) { $('#notice').hidden = false; $('#notice-t').textContent = e.message; }
}
function renderSources() {
  const st = S.status; if (!st) return;
  const chosen = store.get('df_sources', st.defaultSources);
  $('#sources').innerHTML = `<span class="lbl">Sites</span>` + Object.entries(st.sources).filter(([, s]) => !(S.market === 'eu' && s.usOnly)).map(([k, s]) =>
    `<button type="button" class="pick" data-k="${esc(k)}" aria-pressed="${chosen.includes(k)}">${icon('check', 'sm')}${esc(s.label)}</button>`).join('');
  $$('#sources .pick').forEach(b => b.onclick = () => {
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    store.set('df_sources', $$('#sources .pick[aria-pressed=true]').map(x => x.dataset.k));
  });
  $('#sources').hidden = S.mode !== 'live';
}
const setMarket = m => {
  S.market = m; store.set('df_market', m); seg($('#market'), m, setMarket);
  $('#price').closest('.money').querySelector('span').textContent = m === 'eu' ? '€' : '$';
  renderSources(); renderVerdict();
};
setMarket(S.market);
loadStatus();

/* ---------- recent searches ---------- */
function renderRecent() {
  const r = store.get('df_recent', []);
  $('#recent').innerHTML = r.length ? `<span class="lbl">Recent</span>` + r.slice(0, 5).map((x, i) => `<button type="button" class="pick recent" data-i="${i}">${icon('clock', 'sm')}${esc(x)}</button>`).join('') : '';
  $$('#recent .pick').forEach(b => b.onclick = () => { $('#q').value = r[b.dataset.i]; $('#f-search').requestSubmit(); });
}
renderRecent();

/* ---------- mode and verdict ---------- */
const setMode = m => {
  S.mode = m; seg($('#mode'), m, setMode);
  $('#live').hidden = m !== 'live'; $('#ai').hidden = m !== 'ai'; $('#sources').hidden = m !== 'live';
  $('#q').placeholder = m === 'live' ? 'Search any computer or part, e.g. rtx 3070 founders' : 'Ask about any item, e.g. what does a ThinkPad T14 Gen 2 sell for?';
  renderHead(); renderVerdict();
};
setMode('live');
const setSide = v => { S.side = v; store.set('df_side', v); seg($('#side'), v, setSide); renderVerdict(); };
setSide(S.side);
$('#price').oninput = renderVerdict;

function reference() {
  if (S.mode === 'ai') return S.ai?.range?.typical ? { ref: S.ai.range.typical, what: 'typical price found by AI search', c: S.ai.currency } : null;
  const st = S.data?.stats; if (!st) return null;
  if (st.medianSold) return { ref: st.medianSold, what: `typical sold price (${st.soldCount} sales)`, c: S.data.currency };
  if (st.medianAsking) return { ref: st.medianAsking, what: 'typical asking price (no sales found)', c: S.data.currency };
  return null;
}
function renderVerdict() {
  const p = num($('#price').value), r = reference(), v = $('#verdict');
  let li = -1;
  v.className = 'v-big';
  if (!r) { v.classList.add('none'); v.textContent = 'Search first'; $('#vline').textContent = 'Then type the price you found or want.'; }
  else if (!p) { v.innerHTML = `${icon('info', 'lg')}Worth about ${esc(money(r.ref, r.c))}`; $('#vline').textContent = `Based on the ${r.what}. Type a price to see the deal level.`; }
  else {
    const ratio = p / r.ref, d = Math.round((ratio - 1) * 100); li = LEVELS.findIndex(l => ratio <= l[0]);
    if (TONE[li]) v.classList.add(TONE[li]);
    v.innerHTML = `${icon(TONE_I[li], 'lg')}${esc(LEVELS[li][S.side === 'sell' ? 2 : 1])}`;
    $('#vline').textContent = `${money(p, r.c)} is ${Math.abs(d)}% ${d <= 0 ? 'below' : 'above'} the ${r.what} of ${money(r.ref, r.c)}.`;
  }
  $('#levels').innerHTML = LEVELS.map((l, i) => `<div class="${i === li ? 'on' : ''}">${esc(l[S.side === 'sell' ? 2 : 1])}</div>`).join('');
}

/* ---------- search ---------- */
function renderHead() {
  const d = S.mode === 'live' ? S.data : S.ai;
  $('#head').hidden = !d; $('#stats').hidden = !d;
  if (!d) return;
  const stat = (ic, l, v, s) => `<div class="stat"><span class="stat-i">${icon(ic)}</span><div><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div></div>`;
  if (S.mode === 'live') {
    const st = d.stats, c = d.currency, sites = new Set(d.items.map(x => x.site)).size;
    $('#product').textContent = d.product;
    const bits = [`${st.count} listings from ${sites} site${sites === 1 ? '' : 's'}`];
    if (d.flagged) bits.push(`${st.count - st.matched} look like a different item`);
    if (d.demo) bits.push('sample data');
    if (d.cached) bits.push('saved result, no search used');
    if (d.errors.length) bits.push(d.errors.join('; '));
    $('#meta').textContent = bits.join(' · ');
    $('#stats').innerHTML = stat('check', 'Typical sold', money(st.medianSold, c), st.soldCount ? `${st.soldCount} sales found` : 'No sales found')
      + stat('tag', 'Lowest for sale', money(st.lowestAsking, c), st.lowestAsking ? (d.items.find(x => x.price === st.lowestAsking && x.match !== false)?.site || '') : '')
      + stat('trend', 'Typical asking', money(st.medianAsking, c), st.highestAsking ? `up to ${money(st.highestAsking, c)}` : '')
      + stat('box', 'Matching listings', String(st.matched), `of ${st.count} found`);
  } else {
    const rg = d.range || {}, c = d.currency;
    $('#product').textContent = d.q; $('#meta').textContent = `ChatGPT web search${d.cached ? ' · saved result' : ''}`;
    $('#stats').innerHTML = stat('trend', 'Low', money(rg.low, c), 'cheap end') + stat('check', 'Typical', money(rg.typical, c), 'what most sell for') + stat('tag', 'High', money(rg.high, c), 'best condition') + stat('ext', 'Sources', String(d.sources.length), 'pages cited');
  }
}

$('#f-search').onsubmit = async e => {
  e.preventDefault();
  const q = $('#q').value.trim(); if (!q) return;
  const r = store.get('df_recent', []).filter(x => x.toLowerCase() !== q.toLowerCase()); r.unshift(q); store.set('df_recent', r.slice(0, 8)); renderRecent();
  const b = $('#b-search'); busy(b, true, 'Searching');
  const body = { q, condition: $('#cond').value, price: num($('#price').value), market: S.market, sources: store.get('df_sources', S.status?.defaultSources) };
  try {
    if (S.mode === 'live') {
      $('#filters').hidden = true;
      $('#rows').innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
      S.data = await api('/api/search', body);
      S.filter = 'all'; renderRows();
    } else {
      $('#aibox').innerHTML = `<div class="empty flat"><span class="empty-i"><span class="spin"></span></span><div><b>Searching the web</b><div class="soft">ChatGPT is reading sold listings, forums and stores. This takes 20 to 60 seconds.</div></div></div>`;
      S.ai = { ...(await api('/api/ai-search', body)), q, currency: S.market === 'eu' ? 'EUR' : 'USD' };
      renderAI();
    }
    renderHead(); loadStatus();
  } catch (err) {
    (S.mode === 'live' ? $('#rows') : $('#aibox')).innerHTML = empty('alert', 'That did not work', err.message, true);
  } finally { busy(b, false); renderVerdict(); }
};

const isSold = x => x.kind === 'sold' || x.soldCount > 0;
function renderRows() {
  const d = S.data; if (!d) return;
  $('#filters').hidden = false;
  const kinds = { all: 'All', sold: 'Sold', asking: 'For sale', auction: 'Auctions' };
  const cnt = k => d.items.filter(x => k === 'all' || (k === 'sold' ? isSold(x) : x.kind === k)).length;
  $('#filter').innerHTML = Object.entries(kinds).map(([k, l]) => `<button type="button" data-v="${k}">${l} ${cnt(k)}</button>`).join('');
  seg($('#filter'), S.filter, v => { S.filter = v; renderRows(); });
  let list = d.items.filter(x => (S.filter === 'all' || (S.filter === 'sold' ? isSold(x) : x.kind === S.filter)) && !(S.hide && x.match === false));
  const sort = $('#sort').value;
  list.sort(sort === 'sold' ? (a, b) => isSold(b) - isSold(a) || a.price - b.price : sort === 'site' ? (a, b) => a.site.localeCompare(b.site) || a.price - b.price : (a, b) => a.price - b.price);
  $('#count').textContent = `${list.length} shown`;
  $('#rows').innerHTML = list.length ? list.map(x => {
    const u = safeUrl(x.link), img = safeUrl(x.thumb), el = u ? 'a' : 'div';
    const status = x.kind === 'sold' ? tag('check', 'Sold', 'good') : x.soldCount > 0 ? tag('check', `${x.soldCount} sold`, 'good') : x.kind === 'auction' ? tag('gavel', 'Auction') : tag('clock', 'For sale');
    const tags = [x.condition && tag('box', x.condition), x.ship && tag('truck', x.ship), x.match === false && tag('alert', 'Differs: ' + (x.flag || 'not the same item'), 'warn')].filter(Boolean).join('');
    return `<${el} class="row${x.match === false ? ' mis' : ''}"${u ? ` href="${esc(u)}" target="_blank" rel="noopener" title="Open on ${esc(x.site)}"` : ''}>
      <div class="ph">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('image', 'lg')}</div>
      <div class="info">
        <div class="src"><b>${esc(x.site)}</b>${[x.when, x.loc].filter(Boolean).map(v => `<span>· ${esc(v)}</span>`).join('')}</div>
        <div class="t">${esc(x.title)}</div>
        ${x.desc ? `<div class="d">${esc(x.desc)}</div>` : ''}
        ${tags ? `<div class="tags">${tags}</div>` : ''}
      </div>
      <div class="pr"><b>${esc(money(x.price, d.currency))}</b>${status}${u ? `<span class="go">${icon('ext', 'sm')}</span>` : ''}</div>
    </${el}>`;
  }).join('') : empty('list', 'Nothing in this view', 'Try another filter, or show the mismatches again.');
}
$('#sort').onchange = renderRows;
const setHide = v => { S.hide = v; store.set('df_hide', v); $('#hide').setAttribute('aria-pressed', v); $('#hide span').textContent = v ? 'Mismatches hidden' : 'Hide mismatches'; renderRows(); };
$('#hide').onclick = () => setHide(!S.hide);
setHide(S.hide);

function renderAI() {
  const a = S.ai;
  $('#aibox').innerHTML = `
    <div class="ai-h">${icon('spark')}ChatGPT answer</div>
    <div class="ans" id="ans"></div>
    <div class="ai-src">Sources</div>
    ${a.sources.length ? a.sources.map(s => `<a class="srow" href="${esc(s.url)}" target="_blank" rel="noopener"><span class="soft">${icon('ext', 'sm')}</span><div><div class="st">${esc(s.title)}</div><div class="soft small">${esc(s.site)}</div></div></a>`).join('') : '<div class="soft small">No sources were cited.</div>'}
    <div class="note">${icon('info', 'sm')}AI answers summarize many pages and can be wrong. Live listings show the real posts.</div>`;
  $('#ans').textContent = a.answer;
}

/* ---------- photos (shared) ---------- */
async function shrink(file, max = 1400) {
  const bmp = await createImageBitmap(file); const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85);
}

/* ---------- photo check ---------- */
let pPhotos = [];
async function addPhotos(files) {
  for (const f of [...files].filter(f => f.type.startsWith('image/'))) { if (pPhotos.length >= 6) break; try { pPhotos.push(await shrink(f)); } catch {} }
  if (!pPhotos.length) return;
  $('#p-start').hidden = true; $('#p-work').hidden = false;
  $('#p-thumbs').innerHTML = pPhotos.map(u => `<img src="${esc(u)}" alt="Your photo">`).join('');
  $('#p-sum').textContent = `${pPhotos.length} photo${pPhotos.length === 1 ? '' : 's'} added${pPhotos.length < 6 ? ' · drop more to add them' : ''}`;
}
$('#p-cam').onchange = e => addPhotos(e.target.files);
$('#p-up').onchange = e => addPhotos(e.target.files);
for (const zone of [$('#p-start'), $('#p-work')]) {
  zone.ondragover = e => { e.preventDefault(); $('#p-start').classList.add('over'); };
  zone.ondragleave = () => $('#p-start').classList.remove('over');
  zone.ondrop = e => { e.preventDefault(); $('#p-start').classList.remove('over'); addPhotos(e.dataTransfer.files); };
}
$('#p-reset').onclick = () => {
  pPhotos = []; $('#p-cam').value = ''; $('#p-up').value = '';
  $('#p-start').hidden = false; $('#p-work').hidden = true;
  $('#p-res').innerHTML = empty('image', 'Ready', 'Press Check items. It takes about 10 to 30 seconds.');
};
$('#p-go').onclick = async () => {
  const b = $('#p-go'); busy(b, true, 'Checking');
  $('#p-res').innerHTML = '<div class="skel"></div><div class="skel"></div>';
  try {
    const r = await api('/api/photo', { images: pPhotos, notes: $('#p-notes').value, market: S.market });
    const c = cur();
    $('#p-sum').textContent = r.summary || `${r.items.length} item${r.items.length === 1 ? '' : 's'} found`;
    $('#p-res').innerHTML = r.items.length ? r.items.map((it, i) => {
      const ct = it.condition === 'Like new' || it.condition === 'Good' ? 'good' : it.condition === 'Poor' ? 'warn' : '';
      return `<div class="card item">
        <div class="item-h"><div><div class="item-n">${esc(it.name)}</div><div class="src"><span>${esc(it.category)}</span><span>· ${esc(it.confidence)} match</span></div></div>
          <div class="item-v"><div class="l">Likely value</div><div class="v">${esc(money(it.value_low, c))} – ${esc(money(it.value_high, c))}</div></div></div>
        <div class="tags">${tag('check', 'Condition: ' + it.condition, ct)}<span class="soft small" style="align-self:center">${esc(it.condition_note)}</span></div>
        <p>${esc(it.evaluation)}</p>
        ${it.check.length ? `<div class="cl">Check before you buy or sell</div>${it.check.map(x => `<div class="ck">${icon('info', 'sm soft')}${esc(x)}</div>`).join('')}` : ''}
        <div class="btns"><button type="button" class="btn sm" data-price="${i}">${icon('search')}Check prices</button><button type="button" class="btn sm alt" data-label="${i}">${icon('tag')}Make label</button></div>
      </div>`;
    }).join('') : empty('image', 'No product found', 'Try a closer, brighter photo, or include the model sticker.');
    $$('#p-res [data-price]').forEach(x => x.onclick = () => { const it = r.items[x.dataset.price]; go('search'); setMode('live'); $('#q').value = it.search || it.name; $('#f-search').requestSubmit(); });
    $$('#p-res [data-label]').forEach(x => x.onclick = () => { const it = r.items[x.dataset.label]; go('label'); $('#lq').value = it.name; $('#lnotes').value = it.condition_note; lPhotos = pPhotos.slice(0, 4); showLabelThumbs(); });
    loadStatus();
  } catch (err) { $('#p-res').innerHTML = empty('alert', 'That did not work', err.message, true); }
  finally { busy(b, false); }
};

/* ---------- label maker ---------- */
let lPhotos = [], last = null;
function showLabelThumbs() {
  $('#thumbs').innerHTML = lPhotos.map(u => `<img src="${esc(u)}" alt="">`).join('');
  $('#lph-t').textContent = lPhotos.length ? `${lPhotos.length} photo${lPhotos.length === 1 ? '' : 's'} added · tap to change` : 'Add photos (optional, up to 4)';
}
$('#lph').onchange = async () => { lPhotos = []; for (const f of [...$('#lph').files].slice(0, 4)) lPhotos.push(await shrink(f)); showLabelThumbs(); };
$('#f-label').onsubmit = async e => {
  e.preventDefault();
  const b = $('#b-label'); busy(b, true, 'Writing');
  $('#lres').innerHTML = '<div class="skel"></div><div class="skel"></div>';
  try {
    last = await api('/api/label', { text: $('#lq').value, condition: $('#lcond').value, price: num($('#lprice').value), notes: $('#lnotes').value, images: lPhotos, market: S.market });
    last.currency = cur(); renderLabel(); loadStatus();
  } catch (err) { $('#lres').innerHTML = empty('alert', 'That did not work', err.message, true); }
  finally { busy(b, false); }
};
const listingText = r => `${r.title}\n\nPrice: ${money(r.price, r.currency)}\nCondition: ${$('#lcond').value}\n\n${r.description}\n\nSpecs:\n${r.specs.map(s => `- ${s.k}: ${s.v}`).join('\n')}\n\nHighlights:\n${r.highlights.map(h => '- ' + h).join('\n')}`;
function renderLabel() {
  const r = last;
  $('#lres').innerHTML = `
    <div class="lab"><div class="lab-t" id="lab-t"></div><div class="lab-b"><div class="ph">${lPhotos[0] ? `<img src="${esc(lPhotos[0])}" alt="">` : icon('image', 'xl')}</div>
      <div style="flex:1 1 180px"><div class="lab-p">${esc(money(r.price, r.currency))}</div><div class="soft small">${esc($('#lcond').value)}</div><dl>${r.specs.slice(0, 7).map(s => `<dt>${esc(s.k)}</dt><dd>${esc(s.v)}</dd>`).join('')}</dl></div></div></div>
    <div class="btns"><button class="btn" type="button" id="b-png">${icon('download')}Download label</button><button class="btn alt" type="button" id="b-copy">${icon('copy')}Copy listing</button><button class="btn alt" type="button" id="b-title">${icon('copy')}Copy title</button></div>
    <div class="ok" id="cp" aria-live="polite"></div>
    ${r.price_note ? `<div class="note" style="margin:0">${icon('info', 'sm')}${esc(r.price_note)}</div>` : ''}
    ${r.verify.length ? `<div class="card"><div class="h" style="margin-bottom:8px">${icon('alert', 'acc')}Check before you post</div>${r.verify.map(v => `<div class="ck">${icon('info', 'sm soft')}${esc(v)}</div>`).join('')}</div>` : ''}
    <pre class="txt" id="txt"></pre>`;
  $('#lab-t').textContent = r.title;
  $('#txt').textContent = listingText(r);
  const copy = async (t, m) => { try { await navigator.clipboard.writeText(t); $('#cp').textContent = m; } catch { $('#cp').textContent = 'Copy was blocked. Select the text below and copy it.'; } };
  $('#b-copy').onclick = () => copy(listingText(r), 'Listing text copied.');
  $('#b-title').onclick = () => copy(r.title, 'Title copied.');
  $('#b-png').onclick = downloadPng;
}
function wrap(x, t, X, Y, w, lh, max) { const ws = String(t).split(' '); let line = '', n = 0; for (const wd of ws) { const test = line ? line + ' ' + wd : wd; if (x.measureText(test).width > w && line) { x.fillText(line, X, Y); Y += lh; line = wd; if (++n >= max - 1) break; } else line = test; } if (line) x.fillText(line, X, Y); return Y + lh; }
async function downloadPng() {
  const r = last, W = 1080, F = 'Manrope, system-ui, sans-serif', c = document.createElement('canvas'); c.width = W; c.height = W; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, W); x.fillStyle = '#4f46e5'; x.fillRect(0, 0, W, 150);
  x.fillStyle = '#fff'; x.font = `700 48px ${F}`; wrap(x, r.short || r.title, 50, 90, W - 100, 56, 2);
  if (lPhotos[0]) { const im = new Image(); im.src = lPhotos[0]; await im.decode(); const s = Math.max(460 / im.width, 460 / im.height); const sw = 460 / s, sh = 460 / s; x.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 50, 190, 460, 460); }
  else { x.fillStyle = '#f1f5f9'; x.fillRect(50, 190, 460, 460); }
  x.fillStyle = '#0f172a'; x.font = `800 88px ${F}`; x.fillText(money(r.price, r.currency), 550, 285);
  x.fillStyle = '#64748b'; x.font = `30px ${F}`; x.fillText($('#lcond').value, 550, 335);
  let y = 410; for (const s of r.specs.slice(0, 6)) { x.fillStyle = '#64748b'; x.font = `26px ${F}`; x.fillText(s.k, 550, y); x.fillStyle = '#0f172a'; x.font = `600 28px ${F}`; wrap(x, s.v, 720, y, W - 770, 30, 1); y += 44; }
  y = 720; x.font = `30px ${F}`;
  for (const h of r.highlights.slice(0, 5)) { x.fillStyle = '#4f46e5'; x.beginPath(); x.arc(56, y - 10, 6, 0, 7); x.fill(); x.fillStyle = '#0f172a'; y = wrap(x, h, 80, y, W - 130, 38, 2) + 8; }
  const a = document.createElement('a'); a.download = (r.short || 'label').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png'; a.href = c.toDataURL('image/png'); a.click();
}
}
