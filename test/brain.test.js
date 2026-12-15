import { test } from 'node:test';
import assert from 'node:assert/strict';
delete process.env.OPENAI_API_KEY;
const { normalize, fillTotals, quickCheck } = await import('../lib/brain.js');

const deal = over => ({ name: 'Pallet', level: 'excellent', theirPrice: 1000, items: [
  { qty: 10, name: 'OptiPlex 7090', sellsFor: 120, fastSale: 100, offerUpTo: 80 },
  { qty: 2, name: 'Broken', sellsFor: 10, offerUpTo: 0, skip: true }], ...over });

test('answers are cleaned up: letters, limits and at least one item row', () => {
  const a = normalize({ reply: 'x', deals: [deal(), { name: 'ThinkPad', level: 'nonsense', items: [] }], followups: ['a', 'b', 'c', 'd'] }, null);
  assert.deepEqual(a.deals.map(d => d.letter), ['A', 'B']);
  assert.equal(a.deals[1].level, 'careful');
  assert.equal(a.deals[1].items.length, 1);
  assert.equal(a.followups.length, 3);
});

test('pallet totals add up the item rows and skip skipped ones', () => {
  const [d] = normalize({ deals: [deal({ sellsFor: null, offerUpTo: null, fastSale: null })] }, null).deals;
  assert.equal(d.sellsFor, 1200);
  assert.equal(d.offerUpTo, 800);
});

test('a price far above "offer up to" is never called a good deal', () => {
  const d = fillTotals({ theirPrice: 1000, offerUpTo: 800, level: 'excellent', items: [] });
  assert.equal(d.level, 'careful');
});

test('after a deep check the level follows the new numbers', () => {
  const d = { theirPrice: 700, level: 'careful', items: [{ qty: 10, sellsFor: 120, fastSale: 100, offerUpTo: 85 }] };
  fillTotals(d, true);
  assert.equal(d.offerUpTo, 850);
  assert.equal(d.level, 'excellent');
});

test('links to sites the web search never visited are dropped', () => {
  const seen = { urls: new Set(['https://www.ebay.com/itm/1']), hosts: new Set(['ebay.com']) };
  const [d] = normalize({ deals: [deal({ sources: [
    { site: 'eBay', title: 'a', url: 'https://www.ebay.com/itm/1', price: 100, kind: 'sold', date: '' },
    { site: 'Swappa', title: 'b', url: 'https://swappa.com/made-up', price: 100, kind: 'sold', date: '' }] })] }, seen).deals;
  assert.equal(d.sources[0].url, 'https://www.ebay.com/itm/1');
  assert.equal(d.sources[1].url, '');
});

test('without an OpenAI key it gives a sample answer', async () => {
  const one = await quickCheck({ text: 'ThinkPad for $350', files: [], parts: [] });
  assert.equal(one.demo, true);
  assert.equal(one.deals.length, 1);
  const many = await quickCheck({ text: '', files: [{}, {}], parts: [] });
  assert.equal(many.deals.length, 3);
});

const x1 = over => ({ name: 'X1 Carbon Gen 11', level: 'good', theirPrice: null, items: [{
  qty: 1, name: 'X1 Carbon Gen 11', sellsFor: 500, fastSale: 450, offerUpTo: 380, missing: 'CPU, RAM and storage',
  configs: [{ config: 'i5 · 16GB · 256GB', sellsFor: 460, offerUpTo: 330 }, { config: 'i7 · 32GB · 1TB', sellsFor: 750, offerUpTo: 570 }, { config: '', sellsFor: 1, offerUpTo: 1 }] }], ...over });

test('missing specs: a price per configuration, a range, and no single blind number', () => {
  const [d] = normalize({ deals: [x1({ sellsFor: 500, offerUpTo: 380 })] }, null).deals;
  const it = d.items[0];
  assert.equal(it.configs.length, 2); // the empty row is dropped
  assert.equal(it.sellsFor, null);
  assert.equal(it.offerUpTo, null);
  assert.deepEqual(it.range, { sellsLo: 460, sellsHi: 750, offerLo: 330, offerHi: 570 });
  assert.equal(d.offerUpTo, null);
  assert.deepEqual(d.range, { sellsLo: 460, sellsHi: 750, offerLo: 330, offerHi: 570 });
  assert.match(d.ask, /CPU, RAM and storage/);
});

test('missing specs on 10 units: the range is for all of them, and a price far above it is no good deal', () => {
  const deal = x1({ theirPrice: 9000, level: 'excellent' });
  deal.items[0].qty = 10;
  const [d] = normalize({ deals: [deal] }, null).deals;
  assert.equal(d.range.offerHi, 5700);
  assert.equal(d.level, 'careful');
});

test('known specs: configs are ignored and the item keeps its one price', () => {
  const [d] = normalize({ deals: [x1({ items: [{ ...x1().items[0], missing: '' }] })] }, null).deals;
  assert.equal(d.items[0].configs.length, 0);
  assert.equal(d.items[0].offerUpTo, 380);
  assert.equal(d.range, null);
  assert.equal(d.offerUpTo, 380);
});

test('a deep check prices an item with unknown specs from real listings', () => {
  const [d] = normalize({ deals: [x1()] }, null).deals;
  Object.assign(d.items[0], { deep: { soldN: 12 }, sellsFor: 600, offerUpTo: 450 });
  fillTotals(d, true);
  assert.equal(d.range, null);
  assert.equal(d.offerUpTo, 450);
});

test('sources: forums never count, old "retail" reads as store, and every kind is kept', () => {
  const [d] = normalize({ deals: [deal({ sources: [
    { site: 'Reddit', title: 'a', url: '', price: 300, kind: 'forum', used: true, why: '' },
    { site: 'Back Market', title: 'b', url: '', price: 500, kind: 'retail', date: '' },
    { site: 'eBay', title: 'c', url: '', price: 200, kind: 'sold', used: false, why: 'For parts' }] })] }, null).deals;
  assert.deepEqual(d.sources.map(s => [s.kind, s.used]), [['forum', false], ['store', true], ['sold', false]]);
  assert.equal(d.sources[2].why, 'For parts');
});

test('steps: reading, thinking, each search, then the verdict', async () => {
  const { stepsOf } = await import('../lib/brain.js');
  const live = stepsOf([
    { type: 'reasoning', summary: [], _done: true },
    { type: 'web_search_call', status: 'completed', action: { type: 'search', queries: ['x1 carbon sold'] } },
    { type: 'web_search_call', status: 'completed', action: { type: 'open_page', url: 'https://www.swappa.com/listing/1' } },
    { type: 'web_search_call', status: 'in_progress', action: { type: 'search' } }
  ]);
  assert.deepEqual(live.map(s => [s.text, s.done]), [['Reading your message', true], ['Identifying the item', true], ['Searched “x1 carbon sold”', true], ['Read Swappa', true], ['Searching the web', false]]);
});

test('a missing-specs sample answer shows the configurations', async () => {
  const a = await quickCheck({ text: 'Lenovo x1 carbon gen 11', files: [], parts: [] });
  assert.equal(a.deals[0].items[0].configs.length, 6);
  assert.equal(a.deals[0].offerUpTo, null);
  assert.ok(a.steps.length > 3);
});
