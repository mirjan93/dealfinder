{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => (n == null || !isFinite(n)) ? '–' : '$' + Math.round(n).toLocaleString('en-US');
const num = v => { const n = parseFloat(String(v || '').replace(/[^0-9.]/g, '')); return isNaN(n) ? null : n; };
const safeUrl = u => (typeof u === 'string' && u.startsWith('https://')) ? u : '';
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} } };
const LEVELS = [[0.75, 'Excellent deal', 'Sells fast'], [0.9, 'Good deal', 'Competitive'], [1.05, 'Fair price', 'At market'], [1.2, 'A bit high', 'Slow sale'], [Infinity, 'Overpriced', 'Too high']];
const COLORS = ['var(--good)', 'var(--good)', 'var(--ink)', 'var(--warn)', 'var(--bad)'];

let S = { mode: 'live', side: store.get('df_side', 'buy'), filter: 'all', hide: store.get('df_hide', false), data: null, ai: null, status: null };
const api = async (path, body) => {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({ error: 'The server did not answer.' }));
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
};
const seg = (el, val, cb) => { el.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === val); b.onclick = () => cb(b.dataset.v); }); };

/* phone: fold the side panel */
if (matchMedia('(max-width:700px)').matches) $('#extras').open = false;

/* views */
document.querySelectorAll('.nav').forEach(b => b.onclick = () => {
  document.querySelectorAll('.nav').forEach(x => x.classList.toggle('on', x === b));
  $('#v-search').hidden = b.dataset.view !== 'search'; $('#v-label').hidden = b.dataset.view !== 'label';
});

/* status + sources */
async function loadStatus() {
  try {
    S.status = await api('/api/status');
    const chosen = store.get('df_sources', S.status.defaultSources);
    $('#sources').innerHTML = Object.entries(S.status.sources).map(([k, l]) => `<label><input type="checkbox" value="${esc(k)}" ${chosen.includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('');
    $('#sources').onchange = () => store.set('df_sources', [...document.querySelectorAll('#sources input:checked')].map(i => i.value));
    $('#left').textContent = S.status.live ? (S.status.searchesLeft ?? '?') : 'Demo mode';
    const n = [];
    if (!S.status.live) n.push('Live listings are showing demo data. Add your SerpApi key in the server settings to search for real.');
    if (!S.status.ai) n.push('AI web search, mismatch checks and the label maker need an Anthropic API key in the server settings.');
    $('#notice').hidden = !n.length; $('#notice').textContent = n.join(' ');
  } catch (e) { $('#notice').hidden = false; $('#notice').textContent = e.message; }
}
loadStatus();

/* recent */
function renderRecent() {
  const r = store.get('df_recent', []);
  $('#recent').innerHTML = r.map((x, i) => `<button type="button" data-i="${i}">${esc(x)}</button>`).join('') || '<div class="muted" style="padding:0 12px">None yet</div>';
  $('#recent').querySelectorAll('button').forEach(b => b.onclick = () => { $('#q').value = r[b.dataset.i]; $('#f-search').requestSubmit(); });
}
renderRecent();

/* modes */
const setMode = m => { S.mode = m; seg($('#mode'), m, setMode); $('#live').hidden = m !== 'live'; $('#ai').hidden = m !== 'ai'; renderVerdict(); };
setMode('live');
const setSide = v => { S.side = v; store.set('df_side', v); seg($('#side'), v, setSide); renderVerdict(); };
setSide(S.side);
$('#price').oninput = renderVerdict;
$('#hide').setAttribute('aria-pressed', S.hide);
$('#hide').onclick = () => { S.hide = !S.hide; store.set('df_hide', S.hide); $('#hide').setAttribute('aria-pressed', S.hide); $('#hide').textContent = S.hide ? 'Mismatches hidden' : 'Hide mismatches'; renderRows(); };
$('#hide').textContent = S.hide ? 'Mismatches hidden' : 'Hide mismatches';
$('#sort').onchange = renderRows;

/* reference price for the verdict */
function reference() {
  if (S.mode === 'ai' && S.ai?.range?.typical) return { ref: S.ai.range.typical, what: 'typical price found by AI search' };
  const st = S.data?.stats;
  if (!st) return null;
  if (st.medianSold) return { ref: st.medianSold, what: `median sold price (${st.soldCount} sales)` };
  if (st.medianAsking) return { ref: st.medianAsking, what: 'median asking price (no sold prices found)' };
  return null;
}
function renderVerdict() {
  const p = num($('#price').value), r = reference();
  let li = -1;
  if (!r) { $('#verdict').textContent = 'Search first'; $('#verdict').style.color = ''; $('#vline').textContent = 'Then type the price you found or want.'; }
  else if (!p) { $('#verdict').textContent = `Worth about ${money(r.ref)}`; $('#verdict').style.color = ''; $('#vline').textContent = `Based on the ${r.what}. Type a price for a deal level.`; }
  else {
    const ratio = p / r.ref, d = Math.round((ratio - 1) * 100); li = LEVELS.findIndex(l => ratio <= l[0]);
    $('#verdict').textContent = LEVELS[li][S.side === 'sell' ? 2 : 1]; $('#verdict').style.color = COLORS[li];
    $('#vline').textContent = `${money(p)} is ${Math.abs(d)}% ${d <= 0 ? 'below' : 'above'} the ${r.what}, ${money(r.ref)}.`;
  }
  $('#levels').innerHTML = LEVELS.map((l, i) => `<div class="${i === li ? 'on' : ''}">${esc(l[S.side === 'sell' ? 2 : 1])}</div>`).join('');
}
renderVerdict();

/* search */
$('#f-search').onsubmit = async e => {
  e.preventDefault();
  const q = $('#q').value.trim(); if (!q) return;
  const r = store.get('df_recent', []).filter(x => x.toLowerCase() !== q.toLowerCase()); r.unshift(q); store.set('df_recent', r.slice(0, 8)); renderRecent();
  const b = $('#b-search'); b.disabled = true; b.innerHTML = '<span class="spin"></span>Searching';
  const body = { q, condition: $('#cond').value, price: num($('#price').value), sources: store.get('df_sources', S.status?.defaultSources) };
  try {
    if (S.mode === 'live') {
      $('#rows').innerHTML = '<div class="empty"><span class="spin"></span>Checking every site you picked…</div>';
      S.data = await api('/api/search', body);
      $('#head').hidden = false; $('#product').textContent = S.data.product;
      const st = S.data.stats;
      $('#meta').textContent = `${st.count} listings, ${st.matched} match${S.data.flagged ? '' : S.data.demo ? ' (sample flags)' : ' (mismatch check is off)'}${S.data.cached ? ' · saved result, no search used' : ''}${S.data.demo ? ' · demo data' : ''}${S.data.errors.length ? ' · ' + S.data.errors.join('; ') : ''}`;
      renderRows(); loadStatus();
    } else {
      $('#aibox').innerHTML = '<div class="empty"><span class="spin"></span>Searching the web. This takes 20 to 60 seconds…</div>';
      S.ai = await api('/api/ai-search', body);
      $('#head').hidden = false; $('#product').textContent = q; $('#meta').textContent = 'AI answer from a web search';
      renderAI();
    }
  } catch (err) {
    (S.mode === 'live' ? $('#rows') : $('#aibox')).innerHTML = `<div class="empty" style="color:var(--bad)">${esc(err.message)}</div>`;
  } finally { b.disabled = false; b.textContent = 'Search'; renderVerdict(); }
};

function renderRows() {
  const d = S.data; if (!d) return;
  $('#filters').hidden = false;
  const kinds = { all: 'All', sold: 'Sold', asking: 'For sale', auction: 'Auctions' };
  const isSold = x => x.kind === 'sold' || x.soldCount > 0;
  const cnt = k => d.items.filter(x => k === 'all' || (k === 'sold' ? isSold(x) : x.kind === k)).length;
  $('#filter').innerHTML = Object.entries(kinds).map(([k, l]) => `<button type="button" data-v="${k}">${l} ${cnt(k)}</button>`).join('');
  seg($('#filter'), S.filter, v => { S.filter = v; renderRows(); });
  let list = d.items.filter(x => (S.filter === 'all' || (S.filter === 'sold' ? isSold(x) : x.kind === S.filter)) && !(S.hide && x.match === false));
  const sort = $('#sort').value;
  list.sort(sort === 'sold' ? (a, b) => isSold(b) - isSold(a) || a.price - b.price : sort === 'site' ? (a, b) => a.site.localeCompare(b.site) || a.price - b.price : (a, b) => a.price - b.price);
  $('#count').textContent = `${list.length} shown`;
  $('#rows').innerHTML = list.length ? list.map(x => {
    const u = safeUrl(x.link), img = safeUrl(x.thumb);
    const status = x.kind === 'sold' ? '<div class="st sold">(Sold)</div>' : x.soldCount > 0 ? `<div class="st sold">(${esc(x.soldCount)} sold)</div>` : `<div class="st">(${x.kind === 'auction' ? 'Auction' : 'Asking'})</div>`;
    return `<div class="item${x.match === false ? ' mis' : ''}">
      <div class="ph">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : 'No photo'}</div>
      <div class="info">
        <div class="src"><b>${esc(x.site)}</b>${[x.when, x.loc].filter(Boolean).map(v => ' · ' + esc(v)).join('')}</div>
        ${u ? `<a class="t" href="${esc(u)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : `<span class="t">${esc(x.title)}</span>`}
        ${x.desc ? `<div class="d">${esc(x.desc)}</div>` : ''}
        <div class="src">${[x.condition, x.ship].filter(Boolean).map(esc).join(' · ')}</div>
        ${x.match === false ? `<div class="flag">Differs: ${esc(x.flag || 'not the same item')}</div>` : ''}
      </div>
      <div class="pr"><b>${esc(money(x.price))}</b>${status}</div>
    </div>`;
  }).join('') : '<div class="empty">No listings in this view.</div>';
}

function renderAI() {
  const a = S.ai, rg = a.range;
  $('#aibox').innerHTML = `
    ${rg ? `<div class="stats" style="margin-bottom:14px"><div class="stat"><span class="muted">Low</span><b>${esc(money(rg.low))}</b></div><div class="stat"><span class="muted">Typical</span><b>${esc(money(rg.typical))}</b></div><div class="stat"><span class="muted">High</span><b>${esc(money(rg.high))}</b></div></div>` : ''}
    <div class="lbl">AI web search answer</div>
    <div class="ans" id="ans"></div>
    <div class="lbl" style="margin-top:18px">Sources it used</div>
    ${a.sources.length ? a.sources.map(s => `<div class="srcrow"><div><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a><div class="muted">${esc(s.quote)}</div></div></div>`).join('') : '<div class="muted">No sources were cited.</div>'}
    <div class="muted" style="margin-top:12px">AI answers summarize many pages and can be wrong. Switch to Live listings to see the real posts.</div>`;
  $('#ans').textContent = a.answer;
}

/* LABEL */
let photos = [], last = null;
$('#lph').onchange = async () => {
  photos = [];
  $('#thumbs').innerHTML = '';
  for (const f of [...$('#lph').files].slice(0, 4)) {
    const url = await shrink(f); photos.push(url);
    const i = new Image(); i.src = url; i.alt = ''; $('#thumbs').append(i);
  }
};
async function shrink(file, max = 1400) {
  const bmp = await createImageBitmap(file); const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85);
}
$('#f-label').onsubmit = async e => {
  e.preventDefault();
  const b = $('#b-label'); b.disabled = true; b.innerHTML = '<span class="spin"></span>Working'; $('#lstat').textContent = '';
  try {
    last = await api('/api/label', { text: $('#lq').value, condition: $('#lcond').value, price: num($('#lprice').value), notes: $('#lnotes').value, images: photos });
    renderLabel();
  } catch (err) { $('#lres').innerHTML = `<div class="empty" style="color:var(--bad)">${esc(err.message)}</div>`; }
  finally { b.disabled = false; b.textContent = 'Make label'; }
};
const listingText = r => `${r.title}\n\nPrice: ${money(r.price)}\nCondition: ${$('#lcond').value}\n\n${r.description}\n\nSpecs:\n${r.specs.map(s => `- ${s.k}: ${s.v}`).join('\n')}\n\nHighlights:\n${r.highlights.map(h => '- ' + h).join('\n')}`;
function renderLabel() {
  const r = last;
  $('#lres').innerHTML = `<div class="stack">
    <div id="label"><div class="lt"></div><div class="lb"><div class="ph">${photos[0] ? `<img src="${esc(photos[0])}" alt="">` : 'Add a photo'}</div>
      <div><div class="lp">${esc(money(r.price))}</div><div class="muted">${esc($('#lcond').value)}</div><dl>${r.specs.slice(0, 7).map(s => `<dt>${esc(s.k)}</dt><dd>${esc(s.v)}</dd>`).join('')}</dl></div></div></div>
    <div class="row"><button class="btn" type="button" id="b-png">Download label image</button><button class="btn alt" type="button" id="b-copy">Copy listing text</button><button class="btn alt" type="button" id="b-title">Copy title</button><span class="muted" id="cp"></span></div>
    ${r.price_note ? `<div class="muted">${esc(r.price_note)}</div>` : ''}
    ${r.verify.length ? `<div class="card"><div class="lbl">Check before you post</div><ul>${r.verify.map(v => `<li>${esc(v)}</li>`).join('')}</ul></div>` : ''}
    <pre class="txt" id="txt"></pre></div>`;
  $('#label .lt').textContent = r.short || r.title;
  $('#txt').textContent = listingText(r);
  const copy = async (t, m) => { try { await navigator.clipboard.writeText(t); $('#cp').textContent = m; } catch { $('#cp').textContent = 'Copy was blocked. Select the text and copy it.'; } };
  $('#b-copy').onclick = () => copy(listingText(r), 'Listing copied.');
  $('#b-title').onclick = () => copy(r.title, 'Title copied.');
  $('#b-png').onclick = downloadPng;
}
function wrap(x, t, X, Y, w, lh, max) { const ws = String(t).split(' '); let line = '', n = 0; for (const wd of ws) { const test = line ? line + ' ' + wd : wd; if (x.measureText(test).width > w && line) { x.fillText(line, X, Y); Y += lh; line = wd; if (++n >= max - 1) break; } else line = test; } if (line) x.fillText(line, X, Y); return Y + lh; }
async function downloadPng() {
  const r = last, W = 1080, c = document.createElement('canvas'); c.width = W; c.height = W; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, W); x.fillStyle = '#111827'; x.fillRect(0, 0, W, 150);
  x.fillStyle = '#fff'; x.font = '600 50px Inter, sans-serif'; wrap(x, r.short || r.title, 50, 90, W - 100, 56, 2);
  if (photos[0]) { const im = new Image(); im.src = photos[0]; await im.decode(); const s = Math.max(460 / im.width, 460 / im.height); const sw = 460 / s, sh = 460 / s; x.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 50, 190, 460, 460); }
  else { x.fillStyle = '#eef0f3'; x.fillRect(50, 190, 460, 460); }
  x.fillStyle = '#111827'; x.font = '700 92px Inter, sans-serif'; x.fillText(money(r.price), 550, 285);
  x.fillStyle = '#6b7280'; x.font = '30px Inter, sans-serif'; x.fillText($('#lcond').value, 550, 335);
  let y = 410; for (const s of r.specs.slice(0, 6)) { x.fillStyle = '#6b7280'; x.font = '26px Inter, sans-serif'; x.fillText(s.k, 550, y); x.fillStyle = '#111827'; x.font = '600 28px Inter, sans-serif'; wrap(x, s.v, 720, y, W - 770, 30, 1); y += 44; }
  y = 720; x.font = '30px Inter, sans-serif';
  for (const h of r.highlights.slice(0, 5)) { x.fillStyle = '#2563eb'; x.fillRect(50, y - 20, 12, 12); x.fillStyle = '#111827'; y = wrap(x, h, 80, y, W - 130, 38, 2) + 8; }
  const a = document.createElement('a'); a.download = (r.short || 'label').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png'; a.href = c.toDataURL('image/png'); a.click();
}
}
