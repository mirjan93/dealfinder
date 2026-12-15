// Ndoshta: one chat bar. Send text, photos, screenshots, PDFs or lists; the Brain answers
// "is it worth it, and for how much?" for every deal in it. Saved checks live on the server,
// so the phone and the computer see the same list.

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const safeUrl = u => (/^https:\/\//i.test(String(u || '')) ? esc(u) : '');
const OWL = s => `<img class="owl" src="icon.svg" alt="Ndoshta" width="${s}" height="${s}">`;
const WIDE = () => window.matchMedia('(min-width: 1200px)').matches;
const PHONE = () => window.matchMedia('(max-width: 759px)').matches;
const touch = matchMedia('(pointer: coarse)').matches;

const LV = {
  excellent: { label: 'Excellent', icon: 'check2', cls: 'lv-ex' },
  good: { label: 'Good', icon: 'check', cls: 'lv-good' },
  careful: { label: 'OK, be careful', icon: 'warn', cls: 'lv-care' },
  skip: { label: 'Not worth it', icon: 'x', cls: 'lv-skip' }
};
const COLORS = ['#7c3aed', '#2563eb', '#db2777', '#0d9488', '#ea580c', '#65a30d', '#d97706', '#475569', '#92400e', '#0891b2', '#c026d3', '#4f46e5'];
const colorOf = i => COLORS[i % COLORS.length];
const money = (v, approx) => v == null ? '' : `${approx ? '~' : ''}$${Number(v).toLocaleString('en-US', { maximumFractionDigits: v < 100 && v % 1 ? 2 : 0 })}`;
const when = iso => { const d = new Date(iso); return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const timeOrDay = iso => { const d = new Date(iso), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
const levelChip = (lv, small) => lv && LV[lv] ? `<span class="chip ${LV[lv].cls}${small ? ' sm' : ''}">${ic(LV[lv].icon, 'sm')}${LV[lv].label}</span>` : '';
const levelIcon = lv => lv && LV[lv] ? `<span class="lvi ${LV[lv].cls}">${ic(LV[lv].icon)}</span>` : '';
const toneIcon = t => t === 'good' ? `<span class="tone good">${ic('okc', 'sm')}</span>` : t === 'bad' ? `<span class="tone bad">${ic('xc', 'sm')}</span>` : `<span class="tone warn">${ic('warn', 'sm')}</span>`;

const S = {
  status: null, entries: [], check: null, route: { id: null, k: null }, fromList: false,
  side: localStorage.getItem('side') === 'open' && WIDE(), drawer: false,
  q: '', filter: 'all', menu: null, rename: null, undo: null,
  attach: [], sending: false, text: '',
  open: new Set(), all: new Set(), srcSite: {}, warn: null, deep: null, askRefresh: false, contact: new Set(), showAll: false
};

async function api(path, opt = {}) {
  const r = await fetch(path, { ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  if (r.status === 401) { location.href = '/login'; throw new Error('Please sign in again.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `The server answered ${r.status}.`);
  return j;
}
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" data-act="toast">${esc(action.label)}</button>` : ''}`;
  t.hidden = false;
  t.onclick = e => { if (e.target.closest('[data-act="toast"]')) { action.run(); t.hidden = true; } };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; if (action?.done) action.done(); }, action ? 6000 : 4000);
}

// ---------- files the user attaches ----------
const ACCEPT = 'image/*,.pdf,.xlsx,.xls,.csv,.txt';
const MAX_MB = 15;
const kindOf = f => f.type.startsWith('image/') ? 'image' : /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) ? 'pdf' : /\.(xlsx|xls|csv)$/i.test(f.name) ? 'sheet' : 'text';
async function shrink(file) {
  // Photos are made smaller in the browser: faster uploads, same detail for the AI
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1.5e6 && /jpeg|png|webp/.test(file.type)) { bmp.close(); return file; }
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
const b64 = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(file); });
async function sniff(f) {
  // Some phones and apps send files with no type or extension: look at the first bytes instead
  if (f.type && /\.\w{2,4}$/.test(f.name || '')) return f;
  try {
    const h = new Uint8Array(await f.slice(0, 12).arrayBuffer());
    const at = (...b) => b.every((x, i) => h[i] === x);
    const t = at(0xff, 0xd8, 0xff) ? ['image/jpeg', 'jpg'] : at(0x89, 0x50, 0x4e, 0x47) ? ['image/png', 'png'] : at(0x47, 0x49, 0x46) ? ['image/gif', 'gif']
      : at(0x52, 0x49, 0x46, 0x46) && h[8] === 0x57 ? ['image/webp', 'webp'] : at(0x25, 0x50, 0x44, 0x46) ? ['application/pdf', 'pdf']
      : at(0x50, 0x4b, 0x03, 0x04) ? ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'] : null;
    if (!t) return f;
    const name = /\.\w{2,4}$/.test(f.name || '') ? f.name : `${f.name || 'file'}.${t[1]}`;
    return new File([f], name, { type: f.type || t[0] });
  } catch { return f; }
}
async function addFiles(list) {
  for (let f of [...list]) {
    if (S.attach.length >= 20) { toast('Send at most 20 files at once.'); break; }
    f = await sniff(f);
    const a = { name: f.name || 'photo.jpg', kind: kindOf(f), file: f, url: '', problem: '' };
    if (/\.xls$/i.test(a.name)) a.problem = 'Old .xls: save as .xlsx';
    else if (!/^image\//.test(f.type) && !/\.(pdf|xlsx|csv|txt)$/i.test(a.name)) a.problem = 'Can’t read this type';
    if (a.kind === 'image' && !a.problem) { a.file = await shrink(f); a.url = URL.createObjectURL(a.file); }
    if (a.file.size > MAX_MB * 1048576) a.problem = `Over ${MAX_MB} MB`;
    S.attach.push(a);
  }
  drawAttach();
}
function drawAttach() {
  for (const box of document.querySelectorAll('.att')) {
    box.innerHTML = S.attach.map((a, i) => `<span class="fchip${a.problem ? ' bad' : ''}" title="${esc(a.problem || a.name)}">${a.url ? `<img src="${a.url}" alt="">` : `<span class="fic">${ic(a.kind === 'pdf' ? 'file' : a.kind === 'sheet' ? 'sheet' : 'file', 'sm')}</span>`}<span class="fname">${esc(a.name)}</span>${a.problem ? `<span class="ftag">${esc(a.problem)}</span>` : ''}<button type="button" data-act="unattach" data-i="${i}" aria-label="Remove ${esc(a.name)}">${ic('x', 'sm')}</button></span>`).join('');
    box.hidden = !S.attach.length;
  }
}

function composer(placeholder, big) {
  return `<form class="composer${big ? ' big' : ''}" data-form="send">
    <div class="att" hidden></div>
    <div class="cbar">
      <button type="button" class="cbtn" data-act="attach" aria-label="Add photos or files" title="Add photos, PDFs or lists">${ic('clip')}</button>
      <textarea rows="1" name="text" placeholder="${esc(placeholder)}" aria-label="Message">${esc(S.text)}</textarea>
      <button type="button" class="cbtn" data-act="camera" aria-label="Take a photo" title="Take a photo">${ic('cam')}</button>
      <button type="submit" class="send" aria-label="Send"${S.sending ? ' disabled' : ''}>${ic('up')}</button>
    </div></form>`;
}

async function send(form) {
  if (S.sending) return;
  const text = form.text.value.trim();
  const good = S.attach.filter(a => !a.problem);
  if (!text && !good.length) { form.text.focus(); return; }
  S.sending = true; form.querySelector('.send').disabled = true;
  try {
    const files = await Promise.all(good.map(async a => ({ name: a.name, type: a.file.type, data: await b64(a.file) })));
    const follow = S.route.id && S.check;
    const c = follow ? await api(`/api/checks/${S.check.id}/ask`, { method: 'POST', body: { text, files } })
      : await api('/api/checks', { method: 'POST', body: { text, files } });
    S.attach.forEach(a => a.url && URL.revokeObjectURL(a.url));
    S.attach = []; S.text = ''; form.text.value = ''; autosize(form.text); drawAttach();
    S.check = c;
    if (!follow) { S.fromList = false; S.open.clear(); location.hash = `#/c/${c.id}`; }
    else drawConvo(true);
    poll();
    loadEntries();
  } catch (e) { toast(e.message); }
  S.sending = false;
  const b = document.querySelector('.composer .send'); if (b) b.disabled = false;
}
function autosize(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 200) + 'px'; }

// ---------- saved checks (side menu on the computer, drawer on the phone) ----------
async function loadEntries() {
  try { const j = await api('/api/checks'); S.entries = j.entries; drawSide(); if (!S.route.id) drawHomeList(); } catch {}
}
function groups() {
  const q = S.q.trim().toLowerCase();
  const list = S.entries.filter(e => (!q || e.name.toLowerCase().includes(q)) && (S.filter === 'all' || (S.filter === 'pin' ? e.pinned : e.level === S.filter)));
  const now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  const g = { Pinned: [], Today: [], Yesterday: [], Earlier: [] };
  for (const e of list) {
    const d = new Date(e.at).toDateString();
    (e.pinned ? g.Pinned : d === now.toDateString() ? g.Today : d === y.toDateString() ? g.Yesterday : g.Earlier).push(e);
  }
  return g;
}
const keyOf = e => `${e.id}:${e.k}`;
const rowThumb = e => e.thumb ? `<img src="/api/files/${esc(e.thumb)}" alt="" loading="lazy">` : e.letter ? `<b style="color:${colorOf(e.deal)}">${esc(e.letter)}</b>` : ic('img', 'sm');
const rowSub = e => e.status === 'working' ? `<span class="spin"></span>Checking…` : e.status === 'error' ? `<span class="dot lv-skip"></span>Didn’t finish` :
  `${e.level ? `<span class="dot ${LV[e.level].cls}" title="${esc(LV[e.level].label)}"></span>` : ''}${e.offer != null ? `<span>${money(e.offer, e.approx)}</span><span>·</span>` : ''}<span>${timeOrDay(e.at)}</span>`;
function row(e, phone) {
  const k = keyOf(e), on = S.route.id === e.id && (S.route.k || 'm') === e.k;
  const thumb = rowThumb(e), sub = rowSub(e);
  const name = S.rename === k ? `<input class="ren" data-ren="${esc(k)}" value="${esc(e.name)}" aria-label="New name">` : `<span class="rname">${esc(e.name)}</span>`;
  const menu = S.menu === k ? `<div class="rmenu" role="menu">
      <button type="button" role="menuitem" data-act="ren" data-k="${esc(k)}">${ic('edit', 'sm')}Rename</button>
      <button type="button" role="menuitem" data-act="pin" data-k="${esc(k)}">${ic('pin', 'sm')}${e.pinned ? 'Unpin' : 'Pin to top'}</button>
      <button type="button" role="menuitem" class="del" data-act="del" data-k="${esc(k)}">${ic('trash', 'sm')}Delete</button></div>` : '';
  return `<div class="row${on ? ' on' : ''}${phone ? ' ph' : ''}">
    <button type="button" class="ropen" data-act="openEntry" data-k="${esc(k)}"><span class="thumb">${thumb}</span><span class="rtext">${name}<span class="rsub">${sub}</span></span></button>
    ${e.pinned ? `<span class="rpin" title="Pinned">${ic('pin', 'sm')}</span>` : ''}
    <button type="button" class="rmore" data-act="menu" data-k="${esc(k)}" aria-label="More for ${esc(e.name)}" title="Rename, pin or delete">${ic('more', 'sm')}</button>${menu}</div>`;
}
function listHtml(phone) {
  const counts = { pin: 0, excellent: 0, good: 0, careful: 0, skip: 0 };
  for (const e of S.entries) { if (e.pinned) counts.pin++; if (e.level) counts[e.level]++; }
  const g = groups();
  const filt = [['all', 'All'], ['pin', ''], ['excellent', ''], ['good', ''], ['careful', ''], ['skip', '']].map(([k, l]) =>
    `<button type="button" class="fbtn${S.filter === k ? ' on' : ''}" data-act="filter" data-f="${k}" title="${k === 'all' ? 'All' : k === 'pin' ? 'Pinned' : LV[k].label + ' only'}">${k === 'all' ? l : k === 'pin' ? ic('pin', 'sm') : `<span class="dot ${LV[k].cls}"></span>`}${k === 'all' ? '' : `<span>${counts[k]}</span>`}</button>`).join('');
  const body = Object.entries(g).filter(([, v]) => v.length).map(([t, v]) => `<div class="gh">${t}</div>${v.map(e => row(e, phone)).join('')}`).join('')
    || `<div class="empty">${S.entries.length ? 'Nothing matches.' : 'Your checks will show up here.'}</div>`;
  return `<button type="button" class="newbtn" data-act="new">${ic('edit', 'sm')}New check</button>
    <div class="sh"><b>Saved checks</b><span>${S.entries.length} · synced</span></div>
    <label class="hsearch">${ic('search', 'sm')}<input type="search" data-q placeholder="Search saved checks" value="${esc(S.q)}" aria-label="Search saved checks"></label>
    <div class="filters">${filt}</div>
    <div class="rows">${body}</div>
    ${S.status?.signIn ? `<form method="post" action="/logout" class="out"><button class="link">${ic('logout', 'sm')}Sign out ${esc(S.status.user || '')}</button></form>` : ''}`;
}
function drawSide() {
  const slot = $('#slot'), dr = $('#drawer');
  if (slot) {
    slot.classList.toggle('open', S.side);
    $('.panel', slot).innerHTML = `<div class="ptop">${OWL(26)}<button type="button" class="ib" data-act="side" aria-label="Hide saved checks" title="Hide saved checks">${ic('panel')}</button></div>${listHtml(false)}`;
    $('.rail', slot).innerHTML = `${S.route.id ? OWL(32) : ''}<button type="button" class="ib" data-act="side" aria-label="Show saved checks" title="Show saved checks">${ic('panel')}</button><button type="button" class="ib" data-act="new" aria-label="New check" title="New check">${ic('edit')}</button>`;
  }
  if (dr) {
    dr.classList.toggle('open', S.drawer);
    $('.dpanel', dr).innerHTML = `<div class="ptop">${OWL(28)}<button type="button" class="ib" data-act="drawer" aria-label="Close">${ic('x')}</button></div>${listHtml(true)}`;
  }
  const ren = $('[data-ren]'); if (ren) { ren.focus(); ren.select(); }
}

// ---------- home ----------
function drawHome() {
  $('#view').innerHTML = `<div class="home">
    <div class="hero">${OWL(112)}<h1>Buy it? Sell it? For how much?</h1>
    <p>Not sure yet? Show the Brain what you found. It tells you plainly if it’s worth it, and at what price.</p></div>
    ${composer(PHONE() ? 'Ask, or add photos and files' : 'Ask about an item, or add photos and files', true)}
    <div class="hint">Photos, PDFs, Excel lists or links, several at once.</div>
    <div id="homelist"></div></div>`;
  drawAttach(); drawHomeList();
}
function drawHomeList() {
  const box = $('#homelist'); if (!box) return;
  const e = S.entries.slice(0, 3);
  box.innerHTML = e.length ? `<div class="hl"><div class="hlh"><span>Saved checks</span><button type="button" class="link" data-act="seeAll">See all ${S.entries.length} →</button></div>
    ${e.map(x => PHONE()
      ? `<button type="button" class="hlr ph" data-act="openEntry" data-k="${esc(keyOf(x))}"><span class="thumb lg">${rowThumb(x)}</span><span class="rtext"><span class="rname">${esc(x.name)}</span><span class="rsub">${rowSub(x)}</span></span>${ic('down', 'sm go')}</button>`
      : `<button type="button" class="hlr" data-act="openEntry" data-k="${esc(keyOf(x))}"><span class="hn">${esc(x.name)}</span>${x.status === 'working' ? '<span class="soft">Checking…</span>' : levelChip(x.level, true)}<span class="soft">${timeOrDay(x.at)}</span></button>`).join('')}</div>` : '';
}

// ---------- a check ----------
function bubble(text, files) {
  const chips = (files || []).map(f => f.id && f.kind === 'image'
    ? `<a class="uimg" href="/api/files/${esc(f.id)}" target="_blank" rel="noopener"><img src="/api/files/${esc(f.id)}" alt="${esc(f.name)}" loading="lazy"></a>`
    : `<span class="fchip${f.problem ? ' bad' : ''}"><span class="fic">${ic(f.kind === 'sheet' ? 'sheet' : 'file', 'sm')}</span><span class="fname">${esc(f.name)}</span>${f.problem ? `<span class="ftag">${esc(f.problem)}</span>` : ''}</span>`).join('');
  return `<div class="you">${chips ? `<div class="uatt">${chips}</div>` : ''}${text ? `<div class="ubub">${esc(text)}</div>` : ''}</div>`;
}
const brainRow = inner => `<div class="brain"><span class="av" aria-hidden="true">${ic('dots')}</span><div class="bbody">${inner}</div></div>`;
function working(since, files) {
  const s = (Date.now() - new Date(since)) / 1000;
  const n = files?.length || 0;
  const msg = s < 6 ? `Reading ${n ? `${n} file${n > 1 ? 's' : ''}` : 'your message'}…` : s < 25 ? 'Searching the web for real prices…' : s < 50 ? 'Comparing sold prices and fees…' : 'Still working. Big batches take a minute or two.';
  return `<div class="work"><span class="spin"></span>${msg}</div>`;
}

function itemKey(ctx, di, ii) { return `${ctx.turn ?? 'a'}:${di}:${ii}`; }
function sourcesList(list) {
  return (list || []).map(s => `<div class="src">
    <span class="sname">${esc(s.site)}</span><span class="stitle">${esc(s.title)}</span>
    ${s.kind === 'sold' ? '<span class="tag sold">Sold</span>' : s.kind === 'asking' ? '<span class="tag">For sale</span>' : s.kind === 'retail' ? '<span class="tag">Store</span>' : ''}
    <span class="sdate">${esc(s.date)}</span><span class="sprice">${money(s.price)}</span>
    ${s.url ? `<a href="${safeUrl(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(s.site)}">${ic('ext', 'sm')}</a>` : '<span></span>'}</div>`).join('');
}
function deepView(it, key) {
  const d = it.deep;
  const site = S.srcSite[key] || '';
  const sites = d.sites.map(s => `<button type="button" class="site${s.n ? '' : ' none'}${s.error ? ' err' : ''}${site === s.label ? ' on' : ''}" data-act="site" data-key="${esc(key)}" data-site="${esc(s.label)}" title="${esc(s.error || `${s.n} listings, ${s.sold} sold`)}">${esc(s.label)}<span>${s.error ? 'error' : `${s.n}${s.sold ? ` · ${s.sold} sold` : ''}`}</span></button>`).join('');
  let rows = d.listings.filter(x => x.match);
  if (site) rows = rows.filter(x => x.via === site);
  const all = S.all.has(key) || site;
  let shown = rows;
  if (!all) { const seen = new Set(); shown = rows.filter(x => (seen.has(x.via) ? false : seen.add(x.via))); }
  const more = rows.length - shown.length;
  const L = x => `<div class="lst">${x.thumb ? `<img src="${safeUrl(x.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="lph">${ic('img', 'sm')}</span>`}
    <span class="ltext"><span class="ltitle">${esc(x.title)}</span><span class="lsub">${esc(x.site)} · ${x.kind === 'sold' ? '<b class="sold">Sold</b>' : x.kind === 'auction' ? 'Auction' : 'For sale'}${x.date ? ` · ${esc(x.date)}` : ''}${x.grade && x.grade !== '?' ? ` · grade ${esc(x.grade)}` : ''}${x.eur ? ` · €${x.eur}` : ''}</span></span>
    <span class="lprice">${money(x.price)}</span>${x.link ? `<a href="${safeUrl(x.link)}" target="_blank" rel="noopener noreferrer" aria-label="Open listing">${ic('ext', 'sm')}</a>` : '<span></span>'}</div>`;
  return `<div class="how"><div class="hh">${ic('gauge', 'sm')}How it was priced</div>
      <p>${d.soldN ? `Middle of <b>${d.soldN} sold</b> in the last 90 days: <b>${money(d.sellsFor)}</b>.` : `No sales found; based on ${d.askingN} asking prices: <b>${money(d.sellsFor)}</b>.`} ${d.low && d.high ? `Usually ${money(d.low)} to ${money(d.high)}.` : ''} Fast sale (under 2 weeks): ${money(d.fastSale)}. Offer up to <b>${money(it.offerUpTo)}</b>${it.qty > 1 ? ' each' : ''}.${d.demo ? ' <span class="tag">Sample listings: set SERPAPI_KEY for real ones</span>' : ''}</p></div>
    <div class="hh">${ic('globe', 'sm')}Where it was found <span class="soft">· ${d.matched} of ${d.total} listings match · ${d.searches} searches</span></div>
    <div class="sites">${sites}</div>
    <div class="lsts">${shown.map(L).join('') || '<div class="soft small">No matching listings here.</div>'}</div>
    ${!site && !S.all.has(key) && more > 0 ? `<div><button type="button" class="link" data-act="allL" data-key="${esc(key)}">See all ${rows.length} listings</button> <span class="soft small">· showing one per site</span></div>` : ''}
    ${site ? `<button type="button" class="link" data-act="site" data-key="${esc(key)}" data-site="${esc(site)}">Show every site</button>` : ''}`;
}
function itemRows(d, di, ctx) {
  if (d.items.length === 1 && d.items[0].qty === 1) return '';
  return `<div class="items"><div class="ihead"><span>What’s inside · tap an item to see its prices</span><span>Grade</span><span>Sells for</span><span>Offer up to</span><span></span></div>
    ${d.items.map((it, ii) => {
      const key = itemKey(ctx, di, ii), open = S.open.has('i' + key);
      return `<div class="item${open ? ' open' : ''}${it.skip ? ' skipr' : ''}">
        <button type="button" class="irow" data-act="toggle" data-o="${esc('i' + key)}" aria-expanded="${open}">
          <span class="qty"><b>${it.qty.toLocaleString('en-US')}</b>${it.qty === 1 ? 'UNIT' : 'UNITS'}</span>
          <span class="iname"><b>${esc(it.name)}</b>${it.specs && it.specs !== it.name ? `<span>${esc(it.specs)}</span>` : ''}</span>
          <span class="igrade">${it.grade ? `<span class="grade">${esc(it.grade)}</span>` : ''}</span>
          <span class="isell">${money(it.sellsFor, !it.deep)}<span>${it.deep ? `${it.deep.soldN} sold` : it.skip ? 'skip' : 'AI check'}</span></span>
          <span class="ioffer">${it.skip ? '<span class="soft">Skip</span>' : money(it.offerUpTo, !it.deep)}</span>${ic('down', 'chev')}</button>
        ${open ? `<div class="idet">${itemDetail(it, d, di, ii, ctx)}</div>` : ''}</div>`;
    }).join('')}</div>`;
}
function itemDetail(it, d, di, ii, ctx) {
  const key = itemKey(ctx, di, ii);
  if (it.deep) return deepView(it, key);
  const busy = S.deep?.key === key;
  return `<div class="how"><div class="hh">${ic('gauge', 'sm')}How it was priced <span class="soft">· AI check, ${esc(it.confidence)} confidence</span></div><p>${esc(it.how || 'From what the AI found on the web.')}${it.fastSale ? ` Fast sale (under 2 weeks): ${money(it.fastSale, true)}.` : ''}</p></div>
    ${it.sources.length ? `<div class="hh">${ic('globe', 'sm')}What the AI found</div><div class="srcs">${sourcesList(it.sources)}</div>` : ''}
    <button type="button" class="obtn" data-act="deepItem" data-ctx="${esc(ctx.turn ?? '')}" data-d="${di}" data-i="${ii}"${S.deep ? ' disabled' : ''}>${busy ? '<span class="spin"></span>Searching ' + S.status?.searchesPerItem + ' sites…' : `${ic('lens', 'sm')}<b>Deep check this item</b><span>· about ${S.status?.searchesPerItem || 9} searches</span>`}</button>`;
}
function quickBox(d, di, ctx) {
  const rows = d.items.filter(x => !x.skip), done = rows.filter(x => x.deep).length, todo = rows.length - done;
  const per = S.status?.searchesPerItem || 9;
  const wkey = `${ctx.turn ?? 'a'}:${di}`;
  const single = d.items.length === 1 && d.items[0].qty === 1;
  if (!todo) {
    const sold = rows.reduce((a, x) => a + (x.deep?.soldN || 0), 0);
    return `<div class="qbox deepd">${ic('lens')}<div><b>Deep checked.</b> Prices come from real listings on every site, with ${sold} sold in the last 90 days.${single ? '' : ' Open an item to see its listings.'}</div></div>`;
  }
  const run = S.deep?.deal === wkey;
  const btn = run ? `<button type="button" class="obtn" data-act="stopDeep">${ic('stop', 'sm')}<b>Stop</b><span>· item ${S.deep.i + 1} of ${S.deep.n}</span></button>`
    : `<button type="button" class="obtn" data-act="deepDeal" data-ctx="${esc(ctx.turn ?? '')}" data-d="${di}"${S.deep ? ' disabled' : ''}>${ic('lens', 'sm')}<b>${single || todo === 1 ? 'Deep check' : `Deep check all ${todo} items`}</b><span>· about ${todo * per} searches</span></button>`;
  const nSrc = d.sources.length + d.items.reduce((a, x) => a + x.sources.length, 0);
  const warn = S.warn === wkey ? (() => {
    const n = todo * per, pct = Math.round(n / 250 * 100), lo = (n * 0.015).toFixed(2), hi = (n * 0.025).toFixed(2);
    return `<div class="bigwarn">${ic('warn')}<div><p><b>This is a big search.</b> This deal has ${todo} different items. A deep check searches about ${per} sites for each one: about ${n} searches. That’s about ${pct}% of your free SerpApi month (250 searches), or about $${lo} to $${hi} on a paid plan.</p><p>Continue, or stay with the AI prices? They’re usually close enough to decide.</p>
      <div class="wbtns"><button type="button" class="obtn" data-act="noDeep">${ic('sparkle', 'sm')}Stay with AI prices</button><button type="button" class="obtn hot" data-act="yesDeep" data-ctx="${esc(ctx.turn ?? '')}" data-d="${di}">${ic('lens', 'sm')}<b>Yes, deep check all ${todo}</b><span>· about ${n} searches</span></button></div>
      <p class="soft small">Or open one item below and deep check only that one.</p></div></div>`;
  })() : '';
  return warn || `<div class="qbox">${ic('globe')}<div><b>Quick check.</b> The AI searched the web, like ChatGPT, and found ${nSrc || 'a few'} source${nSrc === 1 ? '' : 's'}${done ? `; ${done} of ${rows.length} items are deep checked` : ''}. Good enough to decide. A deep check gets exact sold counts from every site.</div>${btn}</div>`;
}
function contactCard(d, key) {
  const s = d.seller;
  const has = s.company || s.name || s.people.length || s.website || s.address;
  if (!has && !s.note) return '';
  const fb = /facebook/i.test(s.platform) && !s.people.some(p => p.phone || p.email);
  const lines = [s.company || s.name, s.platform, s.website, s.address, ...s.people.map(p => [p.name, p.role, p.phone, p.email].filter(Boolean).join(', '))].filter(Boolean).join('\n');
  const people = s.people.map(p => `<div class="person"><b>${esc(p.name || 'Contact')}</b>${p.role ? `<span class="soft"> · ${esc(p.role)}</span>` : ''}
      ${p.phone ? `<a href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${ic('phone', 'sm')}${esc(p.phone)}</a>` : ''}${p.email ? `<a href="mailto:${esc(p.email)}">${ic('mail', 'sm')}${esc(p.email)}</a>` : ''}</div>`).join('');
  const open = !PHONE() || S.contact.has(key);
  return `<div class="contact"><div class="chead"><span class="cav">${ic(fb ? 'chat' : 'phone', 'sm')}</span><div><b>${esc(s.company || s.name || 'Seller')}</b><div class="soft small">${esc([s.company && s.name !== s.company ? s.name : '', s.platform].filter(Boolean).join(' · '))}</div></div>
      <div class="cbtns">${PHONE() ? `<button type="button" class="obtn sm" data-act="contact" data-key="${esc(key)}">${open ? 'Hide' : 'Contact details'}</button>` : ''}${has ? `<button type="button" class="obtn sm" data-act="copy" data-text="${esc(lines)}">${ic('copy', 'sm')}Copy</button>` : ''}<button type="button" class="obtn sm" data-act="offer" data-name="${esc(d.name)}" data-seller="${esc(s.company || s.name || 'the seller')}">${ic(fb ? 'chat' : 'mail', 'sm')}Write offer</button></div></div>
    ${open ? `<div class="cbody">${s.website ? `<div>${ic('globe', 'sm')}${esc(s.website)}</div>` : ''}${s.address ? `<div>${ic('pin', 'sm')}${esc(s.address)}</div>` : ''}${people}${fb || s.note ? `<div class="soft small">${fb ? ic('chat', 'sm') : ''}${esc(s.note || 'Private seller: message them on Facebook Marketplace.')}</div>` : ''}</div>` : ''}</div>`;
}
function dealDetail(d, di, ctx, single) {
  const sources = d.sources.length ? `<div class="srcbox"><div class="hh">${ic('list', 'sm')}What the AI found${d.sellsFor ? `: about ${money(d.sellsFor)}` : ''}, ${esc(d.confidence)} confidence</div><div class="srcs">${sourcesList(d.sources)}</div></div>` : '';
  const one = d.items.length === 1 && d.items[0].qty === 1;
  const oneDetail = one ? (d.items[0].deep ? `<div class="srcbox">${deepView(d.items[0], itemKey(ctx, di, 0))}</div>` : d.items[0].sources.length && !d.sources.length ? `<div class="srcbox"><div class="hh">${ic('list', 'sm')}What the AI found</div><div class="srcs">${sourcesList(d.items[0].sources)}</div></div>` : '') : '';
  return `${single ? '' : `<p class="dtitle">${esc(d.title)}</p><div class="reasons">${d.reasons.map(r => `<div class="reason">${toneIcon(r.tone)}<span><b>${esc(r.lead)}</b> ${esc(r.text)}</span></div>`).join('')}</div>`}
    ${quickBox(d, di, ctx)}${one && d.items[0].deep ? oneDetail : sources + oneDetail}${itemRows(d, di, ctx)}
    ${d.idea ? `<div class="idea">${ic('bulb', 'sm')}<span><b>Idea:</b> ${esc(d.idea)}</span>${d.ideaSplit ? ic('scissors', 'sm end') : ''}</div>` : ''}
    ${contactCard(d, `${ctx.turn ?? 'a'}:${di}`)}`;
}
function verdictCard(d) {
  const approx = d.items.some(x => !x.skip && !x.deep);
  return `<div class="card verdict"><div class="vtop">${levelIcon(d.level)}<div class="vt"><div class="vname">${esc(d.name)}</div><div class="vtitle">${esc(d.title)}</div></div>
      <div class="vpay"><span>Offer up to</span><b>${money(d.offerUpTo, approx) || '—'}</b><span>${esc(d.offerNote)}</span></div></div>
    <div class="reasons">${d.reasons.map(r => `<div class="reason">${toneIcon(r.tone)}<span><b>${esc(r.lead)}</b> ${esc(r.text)}</span></div>`).join('')}</div>
    <div class="vmeta">${d.theirPrice != null ? `<span>Their price <b>${money(d.theirPrice)}</b></span>` : d.theirPriceNote ? `<span>Their price <b>${esc(d.theirPriceNote)}</b></span>` : ''}${d.sellsFor ? `<span>Sells for <b>${money(d.sellsFor, approx)}</b></span>` : ''}${d.fastSale ? `<span>Fast sale <b>${money(d.fastSale, approx)}</b></span>` : ''}${levelChip(d.level)}</div></div>`;
}
function dealsTable(a, ctx, focus) {
  const deals = focus != null ? [[a.deals[focus], focus]] : a.deals.map((d, i) => [d, i]);
  const rows = deals.map(([d, di]) => {
    const key = `d${ctx.turn ?? 'a'}:${di}`, open = S.open.has(key) || focus != null;
    const approx = d.items.some(x => !x.skip && !x.deep), deepN = d.items.filter(x => x.deep).length;
    return `<div class="deal${open ? ' open' : ''}" style="--dc:${colorOf(di)}">
      <button type="button" class="drow" data-act="toggle" data-o="${esc(key)}" aria-expanded="${open}"${focus != null ? ' disabled' : ''}>
        <span class="letter">${esc(d.letter)}</span>
        <span class="dname"><b>${esc(d.name)}</b><span>${esc(d.sub)}</span></span>
        <span class="dtheir"><span class="pl">Their price</span>${d.theirPrice != null ? money(d.theirPrice) : esc(d.theirPriceNote || '—')}</span>
        <span class="doffer"><span class="pl">Offer up to</span><b>${money(d.offerUpTo, approx) || '—'}</b><span>${esc(d.offerNote)}</span></span>
        <span class="dverd">${levelChip(d.level, true)}${deepN ? `<span class="deepn">${deepN} of ${d.items.length} deep checked</span>` : ''}</span>${focus != null ? '<span></span>' : ic('down', 'chev')}</button>
      ${open ? `<div class="ddet">${dealDetail(d, di, ctx, false)}</div>` : ''}</div>`;
  }).join('');
  return `<div class="card dtable"><div class="dhead"><span>What you sent${focus != null ? '' : ' · tap to open'}</span><span>Their price</span><span>Offer up to</span><span>Verdict</span><span></span></div>${rows}</div>`;
}
function summaryCard(a) {
  const c = { excellent: 0, good: 0, careful: 0, skip: 0 };
  for (const d of a.deals) c[d.level]++;
  const best = a.deals[0];
  const names = { excellent: 'excellent', good: 'good', careful: 'OK, be careful', skip: 'not worth it' };
  return `<div class="card sum"><span class="sic">${ic('layers')}</span><div class="sbody"><b class="sn">${a.deals.length} deals</b>
      <div class="scount">${Object.entries(c).filter(([, n]) => n).map(([k, n]) => `<span class="chip ${LV[k].cls} sm">${ic(LV[k].icon, 'sm')}${n} ${names[k]}</span>`).join('')}</div>
      <p>${esc(a.reply)}</p></div>
    ${best ? `<div class="best"><span>Best deal</span><b>${esc(best.letter)}</b><span>offer up to ${money(best.offerUpTo, best.items.some(x => !x.skip && !x.deep))}</span></div>` : ''}</div>`;
}
function answerHtml(a, ctx) {
  if (!a) return '';
  const demo = a.demo ? `<div class="demo">${ic('sparkle', 'sm')}Sample answer. Real checks start once OPENAI_API_KEY is set on the server.</div>` : '';
  const read = a.read ? `<div class="read">${ic('layers', 'sm')}<span>${esc(a.read)}</span></div>` : '';
  if (!a.deals.length) return `${demo}<div class="reply">${esc(a.reply).replace(/\n/g, '<br>')}</div><button type="button" class="link small" data-act="copy" data-text="${esc(a.reply)}">${ic('copy', 'sm')}Copy</button>`;
  const focus = ctx.focus;
  if (a.deals.length === 1) return `${demo}${read}${verdictCard(a.deals[0])}${dealDetail(a.deals[0], 0, ctx, true)}`;
  if (focus != null && a.deals[focus]) {
    return `${demo}<div class="read">${ic('layers', 'sm')}<span>Deal ${esc(a.deals[focus].letter)} of the ${a.deals.length} deals you sent together on ${new Date(S.check.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.</span><button type="button" class="link" data-act="seeBatch">See all ${a.deals.length} →</button></div>${dealsTable(a, ctx, focus)}`;
  }
  return `${demo}${read}${summaryCard(a)}${dealsTable(a, ctx, null)}`;
}

function entryOf(c, k) { return S.entries.find(e => e.id === c.id && e.k === (k || 'm')); }
function headerCard(c) {
  const k = S.route.k || 'm';
  const e = entryOf(c, k) || { name: c.input.text || 'Check', pinned: false, note: '' };
  const deal = k.startsWith('d') ? c.answer?.deals?.[+k.slice(1)] : c.answer?.deals?.[0];
  const thumb = e.thumb ? `<img src="/api/files/${esc(e.thumb)}" alt="">` : ic('img');
  return `<div class="card hcard"><div class="htop"><span class="thumb lg">${thumb}</span><div class="ht"><b>${esc(e.name)}</b><span class="soft small">${ic('clock', 'sm')}Checked ${when(c.createdAt)} · Prices from that day. Nothing re-searched.</span></div>
      <button type="button" class="obtn sm${e.pinned ? ' on' : ''}" data-act="pinCur">${ic('pin', 'sm')}${e.pinned ? 'Pinned' : 'Pin'}</button>
      <button type="button" class="obtn sm" data-act="askRefresh">${ic('refresh', 'sm')}Refresh prices</button>
      ${deal ? `<div class="hpay"><span>Offer up to</span><b>${money(deal.offerUpTo, deal.items.some(x => !x.skip && !x.deep))}</b></div>` : ''}</div>
    ${S.askRefresh ? `<div class="confirm">${ic('refresh', 'sm')}<span>Refresh prices? This runs a new quick check (a few cents). This saved verdict stays as it is, and deep checks are not re-run unless you ask.</span><button type="button" class="obtn sm" data-act="noRefresh">Cancel</button><button type="button" class="obtn sm hot" data-act="doRefresh">Refresh</button></div>` : ''}
    <label class="note"><span class="hh">${ic('note', 'sm')}Your note</span><textarea data-note="${esc(k)}" rows="2" placeholder="Add a note, like “Bought, paid $4,200”">${esc(e.note)}</textarea>
    <span class="soft small">Write what you paid and what it sold for. Later Ndoshta can compare its prices with what really happened.</span></label></div>
    <div class="divider"><span>The check as it was saved</span></div>`;
}
function drawConvo(scroll) {
  const box = $('#convo'), c = S.check;
  if (!box || !c) return;
  const k = S.route.k;
  const focus = k && k.startsWith('d') && !S.showAll ? +k.slice(1) : null;
  let html = S.fromList && c.status === 'done' ? headerCard(c) : '';
  html += bubble(c.input.text, c.input.files);
  if (c.status === 'working') html += brainRow(working(c.createdAt, c.input.files));
  else if (c.status === 'error') html += brainRow(`<div class="errbox">${ic('warn', 'sm')}<span>${esc(c.error)}</span><button type="button" class="obtn sm" data-act="doRefresh">${ic('refresh', 'sm')}Try again</button></div>`);
  else html += brainRow(answerHtml(c.answer, { turn: null, focus }));
  c.turns.forEach((t, ti) => {
    html += bubble(t.you.text, t.you.files);
    html += brainRow(t.brain.status === 'working' ? working(t.at, t.you.files) : t.brain.status === 'error' ? `<div class="errbox">${ic('warn', 'sm')}<span>${esc(t.brain.error)}</span></div>` : answerHtml(t.brain.answer, { turn: ti, focus: null }));
  });
  const last = c.turns.length ? c.turns[c.turns.length - 1].brain.answer : c.answer;
  if (last?.followups?.length && !busy(c)) html += `<div class="fups">${last.followups.map(f => `<button type="button" class="fup" data-act="fup" data-text="${esc(f)}">↳ ${esc(f)}</button>`).join('')}</div>`;
  box.innerHTML = html;
  if (scroll) [...box.querySelectorAll('.brain')].pop()?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
const busy = c => c.status === 'working' || c.turns.some(t => t.brain.status === 'working');
function drawCheck() {
  $('#view').innerHTML = `<div class="thread"><div id="convo"></div>
    <div class="dock">${composer(PHONE() ? 'Ask a follow-up…' : 'Ask a follow-up, or add more photos…')}<div class="hint">Follow-up questions are saved in this same check.</div></div></div>`;
  drawAttach();
  drawConvo();
}

let pollT = null;
function poll() {
  clearTimeout(pollT);
  if (!S.check || !busy(S.check)) return;
  pollT = setTimeout(async () => {
    try {
      const c = await api(`/api/checks/${S.check.id}`);
      if (S.check?.id !== c.id) return;
      const was = busy(S.check);
      S.check = c;
      drawConvo(was && !busy(c));
      if (!busy(c)) loadEntries();
    } catch {}
    poll();
  }, 2000);
}

// ---------- routing ----------
async function route() {
  const m = location.hash.match(/^#\/c\/(c_[a-z0-9]{12})(?:\/(m|d\d+))?/);
  S.menu = null; S.warn = null; S.askRefresh = false; S.drawer = false;
  if (!m) { S.route = { id: null, k: null }; S.check = null; drawFrame(); drawHome(); drawSide(); return; }
  const changed = S.route.id !== m[1];
  S.route = { id: m[1], k: m[2] || null };
  S.showAll = false;
  drawFrame(); drawSide();
  if (changed || !S.check || S.check.id !== m[1]) {
    $('#view').innerHTML = '<div class="thread"><div class="work"><span class="spin"></span>Opening…</div></div>';
    try { S.check = await api(`/api/checks/${m[1]}`); } catch (e) { $('#view').innerHTML = `<div class="thread"><div class="errbox">${ic('warn', 'sm')}${esc(e.message)}</div></div>`; return; }
    if (S.route.k?.startsWith('d')) S.open.add(`da:${S.route.k.slice(1)}`);
  }
  drawCheck(); poll();
  window.scrollTo(0, 0);
}
function drawFrame() {
  if ($('#slot')) { $('#slot').classList.toggle('open', S.side); return; }
  $('#app').innerHTML = `<div id="slot" class="slot${S.side ? ' open' : ''}"><aside class="rail"></aside><aside class="panel hside-open"></aside></div>
    <div class="main"><header class="phead"><button type="button" class="ib" data-act="drawer" aria-label="Saved checks">${ic('menu')}</button>${S.route.id ? OWL(26) : ''}<span class="sp"></span><button type="button" class="ib" data-act="new" aria-label="New check">${ic('edit')}</button></header>
    <main id="view"></main></div>
    <div id="drawer" class="drawer"><button type="button" class="dim" data-act="drawer" aria-label="Close saved checks" tabindex="-1"></button><aside class="dpanel"></aside></div>
    <input type="file" id="pick" accept="${ACCEPT}" multiple hidden><input type="file" id="snap" accept="image/*" capture="environment" hidden>`;
  $('#pick').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#snap').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
}

// ---------- actions ----------
const findEntry = k => S.entries.find(e => keyOf(e) === k);
async function patchEntry(e, body) {
  try { await api(`/api/checks/${e.id}/entries/${e.k}`, { method: 'PATCH', body }); } catch (err) { toast(err.message); }
  await loadEntries();
}
function ctxArgs(el) { const t = el.dataset.ctx; return { turn: t === '' || t == null ? null : +t, deal: +el.dataset.d }; }
function dealOf(turn, di) { return (turn == null ? S.check.answer : S.check.turns[turn].brain.answer).deals[di]; }
async function deepOne(turn, di, ii) {
  const key = `${turn ?? 'a'}:${di}:${ii}`;
  S.deep = { ...(S.deep || {}), key };
  drawConvo();
  try {
    S.check = await api(`/api/checks/${S.check.id}/deep`, { method: 'POST', body: { turn, deal: di, item: ii } });
    S.open.add('i' + key);
  } catch (e) { toast(e.message); S.deep = { ...S.deep, stop: true }; }
}
async function deepDeal(turn, di) {
  const d = dealOf(turn, di);
  const todo = d.items.map((x, i) => [x, i]).filter(([x]) => !x.skip && !x.deep).map(([, i]) => i);
  S.warn = null;
  S.deep = { deal: `${turn ?? 'a'}:${di}`, n: todo.length, i: 0 };
  for (const [n, ii] of todo.entries()) {
    if (S.deep?.stop) break;
    S.deep.i = n;
    await deepOne(turn, di, ii);
  }
  S.deep = null;
  drawConvo(); loadEntries();
}

document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) { if (S.menu && !ev.target.closest('.rmenu')) { S.menu = null; drawSide(); } return; }
  const a = el.dataset.act;
  if (el.tagName === 'A') return;
  ev.preventDefault();
  switch (a) {
    case 'attach': $('#pick').click(); break;
    case 'camera': touch ? $('#snap').click() : $('#pick').click(); break;
    case 'unattach': { const x = S.attach.splice(+el.dataset.i, 1)[0]; if (x?.url) URL.revokeObjectURL(x.url); drawAttach(); break; }
    case 'side': S.side = !S.side; localStorage.setItem('side', S.side ? 'open' : 'shut'); drawSide(); break;
    case 'drawer': S.drawer = !S.drawer; drawSide(); break;
    case 'seeAll': if (PHONE()) S.drawer = true; else S.side = true; drawSide(); break;
    case 'new': S.drawer = false; if (location.hash && location.hash !== '#/') location.hash = '#/'; else route(); setTimeout(() => $('.composer textarea')?.focus(), 50); break;
    case 'filter': S.filter = el.dataset.f === S.filter && el.dataset.f !== 'all' ? 'all' : el.dataset.f; drawSide(); break;
    case 'openEntry': {
      const e = findEntry(el.dataset.k); if (!e) break;
      S.fromList = true; S.drawer = false; S.open.clear();
      if (!WIDE() && !PHONE()) S.side = false;
      const h = `#/c/${e.id}${e.k === 'm' ? '' : '/' + e.k}`;
      if (location.hash === h) route(); else location.hash = h;
      break;
    }
    case 'menu': S.menu = S.menu === el.dataset.k ? null : el.dataset.k; drawSide(); break;
    case 'ren': S.rename = el.dataset.k; S.menu = null; drawSide(); break;
    case 'pin': { const e = findEntry(el.dataset.k); S.menu = null; if (e) await patchEntry(e, { pinned: !e.pinned }); if (S.route.id) drawConvo(); break; }
    case 'del': {
      const e = findEntry(el.dataset.k); S.menu = null; if (!e) break;
      await patchEntry(e, { hidden: true });
      toast(`Deleted “${e.name}”`, { label: 'Undo', run: () => patchEntry(e, { hidden: false }) });
      if (S.route.id === e.id && (S.route.k || 'm') === e.k) location.hash = '#/';
      break;
    }
    case 'toggle': { const o = el.dataset.o; S.open.has(o) ? S.open.delete(o) : S.open.add(o); drawConvo(); break; }
    case 'site': { const k = el.dataset.key; S.srcSite[k] = S.srcSite[k] === el.dataset.site ? '' : el.dataset.site; drawConvo(); break; }
    case 'allL': S.all.add(el.dataset.key); drawConvo(); break;
    case 'contact': { const k = el.dataset.key; S.contact.has(k) ? S.contact.delete(k) : S.contact.add(k); drawConvo(); break; }
    case 'copy': try { await navigator.clipboard.writeText(el.dataset.text); toast('Copied.'); } catch { toast('Copy did not work here.'); } break;
    case 'offer': case 'fup': {
      const t = $('.composer textarea');
      if (t) { t.value = a === 'fup' ? el.dataset.text : `Write a short offer message to ${el.dataset.seller} for “${el.dataset.name}”.`; S.text = t.value; autosize(t); t.focus(); }
      if (a === 'fup') $('.composer').requestSubmit();
      break;
    }
    case 'deepItem': { const { turn, deal } = ctxArgs(el); await deepOne(turn, deal, +el.dataset.i); S.deep = null; drawConvo(); loadEntries(); break; }
    case 'deepDeal': {
      const { turn, deal } = ctxArgs(el), d = dealOf(turn, deal);
      const todo = d.items.filter(x => !x.skip && !x.deep).length;
      if (todo > 3) { S.warn = `${turn ?? 'a'}:${deal}`; drawConvo(); } else await deepDeal(turn, deal);
      break;
    }
    case 'yesDeep': { const { turn, deal } = ctxArgs(el); await deepDeal(turn, deal); break; }
    case 'noDeep': S.warn = null; drawConvo(); break;
    case 'stopDeep': if (S.deep) S.deep.stop = true; break;
    case 'seeBatch': S.showAll = true; drawConvo(); break;
    case 'pinCur': { const e = entryOf(S.check, S.route.k); if (e) await patchEntry(e, { pinned: !e.pinned }); drawConvo(); break; }
    case 'askRefresh': S.askRefresh = true; drawConvo(); break;
    case 'noRefresh': S.askRefresh = false; drawConvo(); break;
    case 'doRefresh': {
      try { const c = await api(`/api/checks/${S.check.id}/refresh`, { method: 'POST' }); S.check = c; S.fromList = false; S.askRefresh = false; location.hash = `#/c/${c.id}`; loadEntries(); }
      catch (e) { toast(e.message); }
      break;
    }
  }
});
document.addEventListener('submit', ev => { const f = ev.target.closest('[data-form="send"]'); if (f) { ev.preventDefault(); send(f); } });
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.matches('.composer textarea')) { S.text = t.value; autosize(t); }
  if (t.matches('[data-q]')) {
    S.q = t.value;
    const pos = t.selectionStart, inDrawer = !!t.closest('#drawer');
    drawSide();
    const n = $(`${inDrawer ? '#drawer' : '#slot'} [data-q]`); if (n) { n.focus(); n.setSelectionRange(pos, pos); }
  }
});
document.addEventListener('keydown', ev => {
  const t = ev.target;
  if (t.matches('.composer textarea') && ev.key === 'Enter' && !ev.shiftKey && !touch && !ev.isComposing) { ev.preventDefault(); t.form.requestSubmit(); }
  if (t.matches('[data-ren]')) {
    if (ev.key === 'Enter') { ev.preventDefault(); t.blur(); }
    if (ev.key === 'Escape') { S.rename = null; drawSide(); }
  }
  if (ev.key === 'Escape' && (S.drawer || S.menu)) { S.drawer = false; S.menu = null; drawSide(); }
});
document.addEventListener('focusout', async ev => {
  const t = ev.target;
  if (t.matches('[data-ren]')) {
    const e = findEntry(t.dataset.ren); S.rename = null;
    if (e && t.value.trim() && t.value.trim() !== e.name) await patchEntry(e, { title: t.value.trim() }); else drawSide();
    if (S.route.id) drawConvo();
  }
  if (t.matches('[data-note]')) {
    const e = entryOf(S.check, t.dataset.note);
    if (e && t.value !== e.note) { await patchEntry(e, { note: t.value }); toast('Note saved.'); }
  }
});
document.addEventListener('paste', ev => {
  const files = [...(ev.clipboardData?.files || [])];
  if (files.length && ev.target.closest?.('.composer')) { ev.preventDefault(); addFiles(files); }
});
document.addEventListener('dragover', ev => { if ([...(ev.dataTransfer?.types || [])].includes('Files')) ev.preventDefault(); });
document.addEventListener('drop', ev => { if (ev.dataTransfer?.files?.length) { ev.preventDefault(); addFiles(ev.dataTransfer.files); } });
window.addEventListener('hashchange', route);
window.addEventListener('resize', () => { if (!WIDE() && S.side && PHONE()) { S.side = false; drawSide(); } });

(async () => {
  route();
  try { S.status = await api('/api/status'); } catch {}
  await loadEntries();
  if (S.route.id) drawConvo();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();
