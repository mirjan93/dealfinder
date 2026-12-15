import { test } from 'node:test';
import assert from 'node:assert/strict';
delete process.env.OPENAI_API_KEY;
const { deepItem, applyDeep, PLAN, SEARCHES_PER_ITEM } = await import('../lib/deep.js');

const item = { qty: 10, name: 'Dell OptiPlex 7090 i5-10500 8GB 256GB', search: 'OptiPlex 7090 i5-10500', sellsFor: 120, fastSale: 100, offerUpTo: 84, confidence: 'medium' };

test('one deep check is 9 searches: US and Europe, 3 Facebook cities', () => {
  assert.equal(SEARCHES_PER_ITEM, 9);
  assert.equal(PLAN.filter(p => p.source === 'facebook').length, 3);
  assert.ok(PLAN.some(p => p.market === 'eu'));
});

test('real searches: euro prices become dollars, sold counts and parts-only listings', async () => {
  const calls = [];
  const serp = async (source, q, opt) => {
    calls.push([source, opt.market]);
    if (source === 'ebay' && opt.market === 'eu') return [{ title: 'OptiPlex 7090', price: 100, kind: 'asking', link: 'https://www.ebay.de/itm/1' }];
    if (source === 'ebay') return [
      ...[110, 115, 120, 125].map((p, i) => ({ title: 'OptiPlex 7090 i5', price: p, kind: 'sold', link: `https://www.ebay.com/itm/${i}` })),
      { title: 'OptiPlex 7090 for parts', price: 20, kind: 'sold', link: 'https://www.ebay.com/itm/9' }];
    if (source === 'walmart') throw new Error('Walmart did not answer');
    return [];
  };
  const d = await deepItem(item, { serpKey: 'k', serp });
  assert.equal(calls.length, 9);
  assert.equal(d.demo, false);
  assert.equal(d.soldN, 4);
  assert.equal(d.listings.find(x => x.eur === 100).price, 110);
  assert.equal(d.listings.find(x => /parts/.test(x.title)).match, false);
  assert.equal(d.sites.find(s => s.label === 'Facebook Marketplace').searches, 3);
  assert.match(d.sites.find(s => s.label === 'Walmart').error, /did not answer/);
  assert.ok(d.sellsFor >= 110 && d.sellsFor <= 125);
  assert.equal(d.confidence, 'medium');
});

test('applying a deep check keeps the quick check margin and the old numbers', async () => {
  const it = { ...item };
  applyDeep(it, { sellsFor: 140, fastSale: 120, confidence: 'high' });
  assert.equal(it.quick.sellsFor, 120);
  assert.equal(it.sellsFor, 140);
  assert.equal(it.offerUpTo, 100); // 70% like the quick check, rounded to $5
  applyDeep(it, { sellsFor: 140, fastSale: 120, confidence: 'high' });
  assert.equal(it.offerUpTo, 100);
});

test('without a SerpApi key it shows sample listings', async () => {
  const d = await deepItem(item, {});
  assert.equal(d.demo, true);
  assert.ok(d.listings.length > 0);
});

test('a deep check of an item with unknown specs keeps the margin of its configurations', async () => {
  const { applyDeep } = await import('../lib/deep.js');
  const it = { qty: 1, sellsFor: null, offerUpTo: null, range: { sellsLo: 400, sellsHi: 800, offerLo: 300, offerHi: 600 } };
  applyDeep(it, { sellsFor: 600, fastSale: 540, confidence: 'medium' });
  assert.equal(it.offerUpTo, 450);
});
