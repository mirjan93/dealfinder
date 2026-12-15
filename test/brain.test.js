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
