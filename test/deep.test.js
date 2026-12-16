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

test('a live eBay listing with "12 sold" is not counted as a sale; site chips count only matches', async () => {
  const serp = async (source, q, opt) => {
    if (source === 'ebay' && opt.market === 'us') return [
      { title: 'OptiPlex 7090 i5 (refurbisher)', price: 150, kind: 'asking', soldCount: 12, condition: 'Used' },
      { title: 'OptiPlex 7090 i5', price: 120, kind: 'sold', condition: 'Used' },
      { title: 'OptiPlex 7090 for parts', price: 30, kind: 'sold', condition: 'For parts' }];
    return [];
  };
  const d = await deepItem(item, { serpKey: 'k', serp });
  assert.equal(d.soldN, 1);
  assert.equal(d.listings.find(x => /refurbisher/.test(x.title)).kind, 'asking');
  const ebay = d.sites.find(s => s.label === 'eBay');
  assert.equal(ebay.found, 3);
  assert.equal(ebay.n, 2);
  assert.equal(ebay.sold, 1); // the "for parts" sale doesn't match, so the chip agrees with the header
});

test('new and retail listings are shown but left out of a used price and range', async () => {
  const serp = async (source, q, opt) => {
    if (source === 'ebay' && opt.market === 'us') return [110, 120, 130].map(p => ({ title: 'OptiPlex 7090 i5', price: p, kind: 'sold', condition: 'Pre-Owned' }));
    if (source === 'google' && opt.market === 'us') return [{ title: 'OptiPlex 7090 i5', price: 2000, kind: 'asking', condition: 'New' }];
    return [];
  };
  const d = await deepItem({ ...item, grade: 'A' }, { serpKey: 'k', serp });
  assert.equal(d.high, 130);
  assert.equal(d.newOut, 1);
  assert.equal(d.listings.find(x => x.price === 2000).counted, false);
});

test('every listing is judged in batches; a batch the AI never answered is left out', async () => {
  const { judgeAll } = await import('../lib/deep.js');
  const listings = Array.from({ length: 200 }, (_, i) => ({ title: 't' + i, price: 100, match: true, grade: '?' }));
  const seen = [];
  const judge = async (it, part, from) => {
    seen.push([from, part.length]);
    if (from === 80) throw new Error('timeout');
    return part.map((_, k) => ({ i: from + k, match: (from + k) % 2 === 0, grade: 'B' }));
  };
  const ok = await judgeAll(item, listings, judge);
  assert.deepEqual(seen.sort((a, b) => a[0] - b[0]), [[0, 80], [80, 80], [160, 40]]);
  assert.equal(ok, 2);
  assert.equal(listings[199].grade, 'B'); // past the first 80, still judged
  assert.equal(listings[90].match, false);
  assert.equal(listings[90].unjudged, true);
  assert.equal(listings[2].match, true);
  assert.equal(listings[3].match, false);
});
