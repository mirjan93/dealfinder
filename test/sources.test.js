import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCES, summarize, level, median } from '../lib/sources.js';

test('eBay listing is normalized', () => {
  const [x] = SOURCES.ebay.parse({ organic_results: [{ title: 'RTX 3070 FE', subtitle: 'Tested', link: 'https://www.ebay.com/itm/1', condition: 'Pre-Owned', price: { from: { raw: '$248.00', extracted: 248 } }, shipping: 'Free delivery', location: 'Located in United States', extracted_quantity_sold: 3, quantity_sold: '3 sold', buying_format: 'buy_it_now', thumbnail: 'https://i.ebayimg.com/a.webp' }, { sponsored: true, title: 'ad' }] });
  assert.equal(x.price, 248); assert.equal(x.kind, 'asking'); assert.equal(x.loc, 'United States'); assert.equal(x.soldCount, 3);
});
test('Facebook sold listing is marked sold', () => {
  const [x] = SOURCES.facebook.parse({ organic_results: [{ title: 'RTX 3070', extracted_price: 230, is_sold: true, link: 'https://www.facebook.com/marketplace/item/1/', location: 'Dayton, OH' }] });
  assert.equal(x.kind, 'sold'); assert.equal(x.price, 230);
});
test('Walmart and Amazon prices are read', () => {
  assert.equal(SOURCES.walmart.parse({ organic_results: [{ title: 'a', primary_offer: { offer_price: 305 }, product_page_url: 'https://www.walmart.com/ip/1' }] })[0].price, 305);
  assert.equal(SOURCES.amazon.parse({ organic_results: [{ title: 'a', extracted_price: 289, link_clean: 'https://www.amazon.com/dp/X' }] })[0].link, 'https://www.amazon.com/dp/X');
});
test('non-https links are dropped', () => {
  assert.equal(SOURCES.google.parse({ shopping_results: [{ title: 'a', extracted_price: 1, product_link: 'javascript:alert(1)' }] })[0].link, '');
});
test('summary prefers sold prices and skips mismatches', () => {
  // "2 sold" on a live listing is not a sale we can price from
  const s = summarize([{ price: 240, kind: 'sold' }, { price: 260, kind: 'asking', soldCount: 2 }, { price: 100, kind: 'sold', match: false }, { price: 300, kind: 'asking' }]);
  assert.equal(s.medianSold, 240); assert.equal(s.soldCount, 1); assert.equal(s.lowestAsking, 260);
});
test('deal levels', () => {
  assert.equal(level(170, 240), 0); assert.equal(level(240, 240), 2); assert.equal(level(400, 240), 4); assert.equal(median([3, 1, 2]), 2);
});
test('a site with no results is empty, not an error; real errors still throw', async () => {
  const { fetchSource } = await import('../lib/sources.js');
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ error: "Walmart hasn't returned any results for this query." }) });
    assert.deepEqual(await fetchSource('walmart', 'x', { serpKey: 'k', market: 'us' }), []);
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ error: 'Invalid API key.' }) });
    await assert.rejects(fetchSource('walmart', 'x', { serpKey: 'k', market: 'us' }), /Invalid API key/);
  } finally { globalThis.fetch = real; }
});
