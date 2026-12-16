import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entries, kindOf, KEY } from '../lib/lines.js';

const deal = (name, o = {}) => ({ name, letter: 'A', files: [], theirPrice: 100, offerUpTo: 120, level: 'good', priceKind: 'price', items: [{ name, qty: 1 }], ...o });
const chat = (first, turns = []) => ({
  id: 'c_aaaaaaaaaaaa', createdAt: '2026-12-14T09:02:00.000Z', status: 'done', input: { text: 'x', files: [] },
  answer: { deals: first }, entries: {},
  turns: turns.map((t, i) => ({ at: `2026-12-14T1${i}:00:00.000Z`, you: { text: '', files: [] }, brain: { status: t ? 'done' : 'working', answer: t && { deals: t } } }))
});

test('one chat: the first message splits into lines, later deals get their own lines', () => {
  const c = chat([deal('Mac Studio'), deal('ThinkPad')], [[deal('Dyson V15')], [], [deal('Pallet 1', { items: [{ name: 'a', qty: 40 }] }), deal('Pallet 2')], null]);
  const l = entries(c);
  assert.deepEqual(l.map(x => x.k), ['d0', 'd1', 't0', 't2d0', 't2d1']);
  assert.deepEqual(l.find(x => x.k === 't0').ref, { turn: 0, deal: 0 });
  assert.equal(l.find(x => x.k === 't2d0').lot, true);
  assert.equal(l.find(x => x.k === 't0').lot, false);
  assert.ok(l.every(x => x.chatN === 5));
  assert.ok(l.every(x => KEY.test(x.k)));
});

test('a re-priced deal updates its line instead of adding one', () => {
  const c = chat([deal('ThinkPad X1', { theirPrice: 350, offerUpTo: 290, level: 'skip' })], [[deal('ThinkPad X1', { theirPrice: 350, offerUpTo: 400, level: 'good' })]]);
  c.entries.m = { title: 'My X1', pinned: true };
  const l = entries(c);
  assert.equal(l.length, 1);
  assert.equal(l[0].k, 'm');
  assert.equal(l[0].name, 'My X1');
  assert.equal(l[0].pinned, true);
  assert.equal(l[0].offerMax, 400);
  assert.deepEqual(l[0].ref, { turn: 0, deal: 0 });
});

test('a new line is marked NEW until it is opened', () => {
  const c = chat([deal('A')], [[deal('B')]]);
  c.turns[0].at = new Date().toISOString();
  assert.equal(entries(c).find(x => x.k === 't0').isNew, true);
  c.entries.t0 = { seen: true };
  assert.equal(entries(c).find(x => x.k === 't0').isNew, false);
});

test('kinds for the weekly graph filter', () => {
  assert.equal(kindOf('120× Chromebook 11 G8'), 'Computers');
  assert.equal(kindOf('60× iPhone 12, mixed grades'), 'Phones');
  assert.equal(kindOf('Sony WH-1000XM5 headphones'), 'Audio');
  assert.equal(kindOf('Dyson V15 Detect vacuum'), 'Home');
  assert.equal(kindOf('Box of vintage toys'), 'Other');
});
