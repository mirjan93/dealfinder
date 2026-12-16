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
  assert.equal(a.deals[1].level, null); // no price, no rating
  assert.equal(a.deals[1].priceKind, 'not_disclosed');
  assert.equal(a.deals[1].items.length, 1);
  assert.equal(a.followups.length, 3);
});

test('pallet totals add up the item rows and skip skipped ones', () => {
  const [d] = normalize({ deals: [deal({ sellsFor: null, offerUpTo: null, fastSale: null })] }, null).deals;
  assert.equal(d.sellsFor, 1200);
  assert.equal(d.offerUpTo, 800);
});

test('the rating is one fixed rule: their price against "offer up to"', () => {
  const at = p => fillTotals({ theirPrice: p, offerUpTo: 800, level: 'excellent', items: [] }).level;
  assert.deepEqual([at(680), at(800), at(920), at(1000)], ['excellent', 'good', 'careful', 'skip']);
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
  assert.equal(d.level, 'skip');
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

test('steps: only the key ones, with the searches added up', async () => {
  const { stepsOf } = await import('../lib/brain.js');
  const live = stepsOf([
    { type: 'reasoning', summary: [], _done: true },
    { type: 'web_search_call', status: 'completed', action: { type: 'search', queries: ['x1 carbon sold'] } },
    { type: 'web_search_call', status: 'completed', action: { type: 'open_page', url: 'https://www.swappa.com/listing/1' } },
    { type: 'web_search_call', status: 'in_progress', action: { type: 'search' } }
  ]);
  assert.deepEqual(live.map(s => [s.text, s.done]), [['Reading your message', true], ['Identifying the items', true], ['Searching for real sales · 2 searches so far', false]]);
  const end = stepsOf([{ type: 'web_search_call', status: 'completed', action: { type: 'search' } }, { type: 'reasoning', _done: true }, { type: 'message', status: 'completed' }], { finished: true });
  assert.deepEqual(end.map(s => s.text), ['Reading your message', 'Identifying the items', 'Searched for real sales · 1 search', 'Comparing sold, store and asking prices', 'Wrote the verdict']);
});

test('confidence: High only after a deep check with 10+ sales; the deal follows where the money is', async () => {
  const { itemConfidence, dealConfidence } = await import('../lib/brain.js');
  assert.equal(itemConfidence({ confidence: 'high' }), 'medium');
  assert.equal(itemConfidence({ confidence: 'high', deep: { soldN: 12 } }), 'high');
  assert.equal(itemConfidence({ confidence: 'high', deep: { soldN: 1 } }), 'low');
  const d = { items: [{ qty: 90, offerUpTo: 145, confidence: 'medium' }, { qty: 20, offerUpTo: 20, confidence: 'low' }] };
  assert.equal(dealConfidence(d), 'medium');
});

test('price asked: a number, bidding or not disclosed', async () => {
  const { priceKindOf } = await import('../lib/brain.js');
  assert.equal(priceKindOf({ theirPrice: 500 }), 'price');
  assert.equal(priceKindOf({ theirPrice: null, theirPriceNote: 'Taking offers' }), 'bidding');
  assert.equal(priceKindOf({ theirPrice: null, priceKind: 'bidding' }), 'bidding');
  assert.equal(priceKindOf({ theirPrice: null, theirPriceNote: 'Ask them' }), 'not_disclosed');
});

test('picking a configuration re-prices the item and the deal, with no search', async () => {
  const { pickConfig } = await import('../lib/brain.js');
  const [d] = normalize({ deals: [x1({ theirPrice: 400 })] }, null).deals;
  pickConfig(d, 0, 1);
  const it = d.items[0];
  assert.equal(it.picked, 1);
  assert.equal(it.offerUpTo, 570);
  assert.equal(it.range, null);
  assert.equal(d.range, null);
  assert.equal(d.offerUpTo, 570);
  assert.equal(d.level, 'excellent');
  assert.match(d.title, /Worth it at \$400/);
  assert.match(it.search, /i7 · 32GB · 1TB/);
  assert.equal(pickConfig(d, 0, 9), null);
});

test('a missing-specs sample answer shows the configurations', async () => {
  const a = await quickCheck({ text: 'Lenovo x1 carbon gen 11', files: [], parts: [] });
  assert.equal(a.deals[0].items[0].configs.length, 6);
  assert.equal(a.deals[0].offerUpTo, null);
  assert.ok(a.steps.length > 3);
});

test('a pallet with one item of unknown specs still adds up the known items into its range', () => {
  const [d] = normalize({ deals: [{ name: 'Mixed', theirPrice: 2000, items: [
    { qty: 10, name: 'T14', sellsFor: 200, offerUpTo: 140 },
    { ...x1().items[0], qty: 2 }] }] }, null).deals;
  assert.deepEqual(d.range, { sellsLo: 2000 + 920, sellsHi: 2000 + 1500, offerLo: 1400 + 660, offerHi: 1400 + 1140 });
  assert.equal(d.level, 'excellent'); // 2000 is 79% of 2540
});
