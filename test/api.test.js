import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-api-'));
for (const k of ['OPENAI_API_KEY', 'SERPAPI_KEY', 'APP_USER', 'APP_PASSWORD', 'APP_USERS', 'RENDER', 'NODE_ENV']) delete process.env[k];
const { app } = await import('../app.js');

const server = app.listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
after(() => server.close());
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (p, method = 'GET', body) => {
  const r = await fetch(base + p, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text() };
};
const until = async (id, ok) => {
  for (let i = 0; i < 50; i++) { const { body } = await call(`/api/checks/${id}`); if (ok(body)) return body; await new Promise(r => setTimeout(r, 40)); }
  throw new Error('check did not finish');
};
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');

test('a check with 2 photos gives 3 sample deals, saved with its own rows', async () => {
  const r = await call('/api/checks', 'POST', { text: 'Worth it?', files: [{ name: 'a.png', type: 'image/png', data: PNG }, { name: 'b.png', type: 'image/png', data: PNG }] });
  assert.equal(r.status, 201);
  const c = await until(r.body.id, b => b.status === 'done');
  assert.equal(c.answer.deals.length, 3);
  const list = (await call('/api/checks')).body;
  assert.deepEqual(list.entries.filter(e => e.id === c.id).map(e => e.k), ['d0', 'd1', 'd2']);

  // the photo can be opened again, by its owner
  const f = await fetch(`${base}/api/files/${c.input.files[0].id}`);
  assert.equal(f.status, 200);
  assert.equal(f.headers.get('content-type'), 'image/png');
});

test('rename, pin, note and delete (with undo) one row', async () => {
  const { body: c } = await call('/api/checks', 'POST', { text: 'ThinkPad X1 for $350' });
  await until(c.id, b => b.status === 'done');
  let r = await call(`/api/checks/${c.id}/entries/m`, 'PATCH', { title: 'My ThinkPad', pinned: true, note: 'Bought, paid $300' });
  assert.deepEqual(r.body.entries.m, { title: 'My ThinkPad', pinned: true, note: 'Bought, paid $300' });
  const row = (await call('/api/checks')).body.entries.find(e => e.id === c.id);
  assert.equal(row.name, 'My ThinkPad'); assert.equal(row.pinned, true); assert.equal(row.note, 'Bought, paid $300');
  await call(`/api/checks/${c.id}/entries/m`, 'PATCH', { hidden: true });
  assert.equal((await call('/api/checks')).body.entries.some(e => e.id === c.id), false);
  await call(`/api/checks/${c.id}/entries/m`, 'PATCH', { hidden: false });
  assert.equal((await call('/api/checks')).body.entries.some(e => e.id === c.id), true);
});

test('deep check of one item adds listings and sold counts', async () => {
  const { body: c } = await call('/api/checks', 'POST', { text: 'pallet', files: [{ name: 'a.png', type: 'image/png', data: PNG }, { name: 'b.png', type: 'image/png', data: PNG }] });
  await until(c.id, b => b.status === 'done');
  const r = await call(`/api/checks/${c.id}/deep`, 'POST', { deal: 0, item: 0 });
  assert.equal(r.status, 200);
  const it = r.body.answer.deals[0].items[0];
  assert.ok(it.deep.listings.length > 0);
  assert.ok(it.quick);
  assert.equal((await call(`/api/checks/${c.id}/deep`, 'POST', { deal: 0, item: 99 })).status, 404);
});

test('follow-ups stay inside the same check', async () => {
  const { body: c } = await call('/api/checks', 'POST', { text: 'ThinkPad X1 for $350' });
  await until(c.id, b => b.status === 'done');
  const r = await call(`/api/checks/${c.id}/ask`, 'POST', { text: 'What about grade B?' });
  assert.equal(r.status, 201);
  const done = await until(c.id, b => b.turns[0]?.brain.status === 'done');
  assert.match(done.turns[0].brain.answer.reply, /grade B/);
});

test('refresh prices makes a new check and keeps the old one', async () => {
  const { body: c } = await call('/api/checks', 'POST', { text: 'ThinkPad X1 for $350' });
  await until(c.id, b => b.status === 'done');
  const r = await call(`/api/checks/${c.id}/refresh`, 'POST', {});
  assert.equal(r.status, 201);
  assert.notEqual(r.body.id, c.id);
  assert.equal(r.body.refreshedFrom, c.id);
  assert.equal((await call(`/api/checks/${c.id}`)).status, 200);
});

test('empty sends and unknown checks get plain errors', async () => {
  assert.equal((await call('/api/checks', 'POST', { text: '  ' })).status, 400);
  assert.equal((await call('/api/checks/c_000000000000')).status, 404);
  assert.equal((await call('/api/files/../../etc/passwd')).status, 404);
});

test('a pallet: picking the specs re-prices it from the table, with no new search', async () => {
  const { body: c } = await call('/api/checks', 'POST', { text: 'Pallet from Peabody, they want $21,000' });
  const done = await until(c.id, b => b.status === 'done');
  const d = done.answer.deals[0];
  assert.equal(d.items.length, 5);
  assert.equal(d.priceKind, 'price');
  assert.equal(d.level, 'skip'); // $21,000 is 17% over the most it's worth
  assert.ok(d.range);
  const r = await call(`/api/checks/${c.id}/pick`, 'POST', { deal: 0, item: 1, config: 3 });
  assert.equal(r.status, 200);
  const p = r.body.answer.deals[0];
  assert.equal(p.items[1].picked, 3);
  assert.equal(p.range, null);
  assert.equal(p.offerUpTo, 13050 + 30 * 120 + 420 + 400 + 400);
  assert.equal(r.body.turns.length, 0); // nothing was asked, nothing searched
  assert.equal((await call(`/api/checks/${c.id}/pick`, 'POST', { deal: 0, item: 0, config: 0 })).status, 404);
});

test('a pallet that is up for bidding has no rating yet', async () => {
  const { body: c } = await call('/api/checks', 'POST', { text: 'Pallet auction, bidding open' });
  const d = (await until(c.id, b => b.status === 'done')).answer.deals[0];
  assert.equal(d.priceKind, 'bidding');
  assert.equal(d.level, null);
});

test('a new deal later in the same chat becomes its own line, and NEW goes away once seen', async () => {
  const { body: c } = await call('/api/checks', 'POST', { text: 'ThinkPad X1 Carbon for $350' });
  await until(c.id, b => b.status === 'done');
  await call(`/api/checks/${c.id}/ask`, 'POST', { text: 'And this pallet?', files: [] });
  await until(c.id, b => b.turns[0]?.brain.status === 'done');
  let rows = (await call('/api/checks')).body.entries.filter(e => e.id === c.id);
  assert.deepEqual(rows.map(e => e.k), ['m', 't0']);
  assert.equal(rows[1].isNew, true);
  assert.equal((await call(`/api/checks/${c.id}/entries/t0`, 'PATCH', { seen: true })).status, 200);
  rows = (await call('/api/checks')).body.entries.filter(e => e.id === c.id);
  assert.equal(rows[1].isNew, false);
  assert.equal((await call(`/api/checks/${c.id}/entries/x9`, 'PATCH', { seen: true })).status, 404);
});
