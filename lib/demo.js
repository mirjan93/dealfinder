import { fillTotals, titleOf } from './brain.js';

// Sample answers, used only while no OPENAI_API_KEY / SERPAPI_KEY is set, so every screen can be tried first.
// Prices here are made up for the demo.
const SEARCH = { eBay: 'ebay.com/sch/i.html?_nkw=', Swappa: 'swappa.com/search?q=', 'Back Market': 'backmarket.com/en-us/search?q=', Reddit: 'reddit.com/search/?q=', 'Facebook Marketplace': 'facebook.com/marketplace/search/?query=' };
const src = (site, title, price, kind, date, q, why = '', used = true) => ({ site, title, url: `https://www.${SEARCH[site] || 'google.com/search?q='}${encodeURIComponent(q)}`, price, kind, date, used, why });
const item = (qty, name, specs, grade, sellsFor, offerUpTo, conf, how, extra = {}) => ({
  qty, name, specs, grade, sellsFor, fastSale: Math.round(sellsFor * 0.88), offerUpTo, confidence: conf, how, search: name, skip: false, missing: '', configs: [], range: null,
  sources: [src('eBay', name + ', used', Math.round(sellsFor * 1.03), 'sold', 'Dec 9', name, 'Same spec, sold'), src('Swappa', name, Math.round(sellsFor * 0.96), 'sold', 'Dec 3', name, 'Same spec, sold')], deep: null, ...extra
});
// What a real answer carries about the search; made up here
const searched = (searches, sites) => ({ searches, queries: [], pages: sites.reduce((a, [, n]) => a + n, 0), siteN: sites.length, sites: sites.map(([site, n]) => ({ site, n })) });
const steps = list => list.map(text => ({ text, done: true }));
const none = { name: '', company: '', website: '', platform: '', address: '', note: '', people: [] };

const X1 = {
  name: 'Lenovo ThinkPad X1 Carbon Gen 10', sub: 'Facebook Marketplace · like new · i5 12th gen, 16GB, 256GB, touch · ships for $14', files: [1], qty: 1,
  theirPrice: 350, theirPriceNote: '', sellsFor: 420, fastSale: 370, offerUpTo: 290, offerNote: 'plus shipping',
  level: 'careful', title: 'Not at $350. Offer $290; at $364 delivered there’s little left for you.',
  reasons: [
    { tone: 'good', lead: 'It sells for about $420.', text: 'Usually between $360 and $480.' },
    { tone: 'bad', lead: 'At $364 delivered, you’d make about $55 on Facebook and nothing on eBay.', text: 'eBay fees take about $57. At $290 you’d make about $115 selling locally.' },
    { tone: 'warn', lead: 'No returns, and “4K plus touch” is a rare mix on this model.', text: 'Ask for a photo of Settings > Display, and confirm there’s no BIOS or company lock.' }
  ],
  idea: '', ideaSplit: false, confidence: 'medium',
  items: [item(1, 'ThinkPad X1 Carbon Gen 10 i5 16GB 256GB', 'i5-1245U · 16GB · 256GB · touch', 'A', 420, 290, 'medium', 'Middle of 6 recent sales the AI found on eBay and Swappa, with this spec.')],
  seller: { ...none, name: 'Haroon N.', platform: 'Facebook Marketplace', note: 'Private seller: message them on Facebook.' },
  sources: [
    src('eBay', 'ThinkPad X1 Carbon Gen 10 i5-1245U 16GB 256GB, touch', 435, 'sold', 'Dec 9', 'x1 carbon gen 10 i5 16gb 256gb', 'Same spec, sold'),
    src('eBay', 'Lenovo X1 Carbon G10 14" i5 16/256', 405, 'sold', 'Dec 4', 'x1 carbon g10 i5 16 256', 'Same spec, light wear, sold'),
    src('Swappa', 'ThinkPad X1 Carbon Gen 10, i5, 16GB, 256GB', 410, 'sold', 'Nov 28', 'x1 carbon gen 10', 'Same spec, sold'),
    src('Back Market', 'ThinkPad X1 Carbon Gen 10 i5 16GB 256GB, Good', 489, 'store', 'Dec 12', 'x1 carbon gen 10', 'Store price with warranty, a cross-check'),
    src('Facebook Marketplace', 'X1 Carbon Gen 10 i5 like new', 380, 'asking', 'Dec 11', 'x1 carbon gen 10', 'Asking price, not sold yet'),
    src('eBay', 'X1 Carbon Gen 10 i7-1260P 32GB 1TB', 610, 'sold', 'Dec 7', 'x1 carbon gen 10 i7', 'i7 with 32GB, not this spec', false),
    src('Reddit', 'r/thinkpad: what is my X1 Gen 10 worth?', null, 'forum', 'Nov 30', 'x1 carbon gen 10 worth', 'Forum talk, not a price source', false)
  ]
};
// Specs not given: a price per common configuration, and the question
const cfg = (config, sellsFor, offerUpTo) => ({ config, sellsFor, offerUpTo });
const X1G11 = {
  name: 'Lenovo ThinkPad X1 Carbon Gen 11', sub: 'No specs given yet', files: [], qty: 1,
  theirPrice: null, theirPriceNote: 'Not given', sellsFor: null, fastSale: null, offerUpTo: null, offerNote: '',
  level: 'careful', title: 'Depends on the specs: worth $330 to $720 to you.',
  reasons: [
    { tone: 'warn', lead: 'The CPU, RAM and storage change the price a lot.', text: 'An i7 with 32GB sells for about $200 more than the base i5 with 16GB.' },
    { tone: 'good', lead: 'Sales are steady.', text: 'About 40 sold on eBay in the last 90 days, across all specs.' },
    { tone: 'warn', lead: 'RAM is soldered.', text: 'It can’t be upgraded, so the spec it has is the spec you sell.' }
  ],
  idea: '', ideaSplit: false, confidence: 'medium', ask: 'Which CPU, RAM and storage does it have? A photo of the sticker or of Settings > System is enough.',
  range: { sellsLo: 460, sellsHi: 880, offerLo: 330, offerHi: 720 },
  items: [{
    qty: 1, name: 'ThinkPad X1 Carbon Gen 11', specs: '', grade: '', sellsFor: null, fastSale: null, offerUpTo: null, confidence: 'medium',
    how: 'Middle of eBay sales per spec in the last 90 days, checked against Back Market and Swappa.', search: 'ThinkPad X1 Carbon Gen 11', skip: false,
    missing: 'CPU, RAM and storage',
    configs: [cfg('i5-1335U · 16GB · 256GB', 460, 330), cfg('i5-1345U · 16GB · 512GB', 520, 380), cfg('i7-1355U · 16GB · 512GB', 590, 440), cfg('i7-1365U · 32GB · 512GB', 690, 520), cfg('i7-1365U · 32GB · 1TB', 750, 570), cfg('i7-1370P · 64GB · 1TB', 880, 720)],
    range: { sellsLo: 460, sellsHi: 880, offerLo: 330, offerHi: 720 }, sources: [], deep: null
  }],
  seller: { ...none },
  sources: [
    src('eBay', 'ThinkPad X1 Carbon Gen 11 i5-1345U 16GB 512GB', 515, 'sold', 'Dec 10', 'x1 carbon gen 11 i5 16gb 512gb', 'i5, 16GB, 512GB, sold'),
    src('eBay', 'X1 Carbon Gen 11 i7-1365U 32GB 512GB vPro', 699, 'sold', 'Dec 8', 'x1 carbon gen 11 i7 32gb', 'i7, 32GB, 512GB, sold'),
    src('eBay', 'Lenovo X1 Carbon G11 i5-1335U 16/256', 455, 'sold', 'Dec 2', 'x1 carbon g11 i5 16 256', 'Base spec, sold'),
    src('Swappa', 'ThinkPad X1 Carbon Gen 11 i7 32GB 1TB', 760, 'sold', 'Nov 26', 'x1 carbon gen 11', 'i7, 32GB, 1TB, sold'),
    src('Back Market', 'ThinkPad X1 Carbon Gen 11 i7 32GB 512GB, Excellent', 799, 'store', 'Dec 13', 'x1 carbon gen 11', 'Store price with warranty, a cross-check'),
    src('Facebook Marketplace', 'Lenovo X1 Carbon Gen 11', 350, 'asking', 'Dec 12', 'x1 carbon gen 11', 'No specs shown, asking only'),
    src('eBay', 'X1 Carbon Gen 11 for parts, no SSD, cracked screen', 180, 'sold', 'Dec 5', 'x1 carbon gen 11 parts', 'For parts, left out', false),
    src('Reddit', 'r/thinkpad: X1 Carbon Gen 11 price check', null, 'forum', 'Nov 20', 'x1 carbon gen 11 price', 'Forum talk, not a price source', false)
  ]
};
const MAC = {
  name: '23 × Apple Mac Studio, 7 setups', sub: 'Bright World · grade A · M1 Max, M2 Max, M4 Max and 2 M1 Ultra', files: [1], qty: 23,
  theirPrice: null, theirPriceNote: 'Ask them', sellsFor: null, fastSale: null, offerUpTo: null, offerNote: 'for all 23',
  level: 'excellent', title: 'Worth an offer: up to about $24,000 for all 23. They didn’t post a price, so open around $20,000.',
  reasons: [
    { tone: 'good', lead: 'All grade A, and Mac Studios sell fast.', text: 'They usually sell within 2 weeks on eBay and Swappa.' },
    { tone: 'good', lead: 'The 5 M4 Max units are nearly new.', text: 'They sell for about $1,750 each.' },
    { tone: 'warn', lead: 'No price posted.', text: 'Ask Satya for their number before you name yours.' }
  ],
  idea: 'Bright World also sent the ZBooks: one email for both deals can get a better price.', ideaSplit: false, confidence: 'medium',
  items: [
    item(10, 'Mac Studio M1 Max 64GB 2TB', 'M1 Max · 64GB · 2TB', 'A', 1250, 900, 'high', 'Middle of 27 sales in the last 90 days.'),
    item(5, 'Mac Studio M4 Max 36GB 512GB', 'M4 Max · 36GB · 512GB', 'A', 1750, 1300, 'medium', 'Few sales yet; based on 6 sales and current asking prices.'),
    item(3, 'Mac Studio M2 Max 32GB 1TB', 'M2 Max · 32GB · 1TB', 'A', 1300, 950, 'medium', 'Middle of 8 sales the AI found.'),
    item(2, 'Mac Studio M1 Ultra 64GB 1TB', 'M1 Ultra · 64GB · 1TB', 'A', 1900, 1400, 'medium', 'Middle of 5 sales the AI found.'),
    item(3, 'Mac Studio M1 Max 32GB 512GB', 'M1 Max · 32GB · 512GB', 'A', 1050, 760, 'medium', 'Middle of 9 sales the AI found.')
  ],
  seller: { name: 'Bright World', company: 'Bright World Trading', website: 'brightworld.example', platform: 'TheBrokerSite', address: 'Miami, FL', note: '',
    people: [{ name: 'Satya', role: 'Sales', phone: '+1 305 555 0142', email: 'satya@brightworld.example' }] },
  sources: []
};
const OPTI = {
  name: '400 × Dell OptiPlex 7090', sub: 'Desktop Depot · grade B · i5-10500, 8GB, 256GB · no Windows license sticker', files: [2], qty: 400,
  theirPrice: 74000, theirPriceNote: '', sellsFor: 74000, fastSale: 62000, offerUpTo: 52000, offerNote: 'for all 400',
  level: 'skip', title: 'Skip at $74,000. They sell for about $185 each, the same as their price.',
  reasons: [
    { tone: 'bad', lead: 'No room for profit.', text: 'They ask $185 each; that’s what they sell for.' },
    { tone: 'warn', lead: '400 units is slow to sell.', text: 'Local buyers take a few at a time.' }
  ],
  idea: 'Ask for 40 of them at $130 each instead.', ideaSplit: true, confidence: 'medium',
  items: [item(400, 'Dell OptiPlex 7090 SFF i5-10500 8GB 256GB', 'i5-10500 · 8GB · 256GB SSD', 'B', 185, 130, 'medium', 'Middle of 40 eBay sales of this spec, minus 5% for grade B.')],
  seller: { ...none, company: 'Desktop Depot', platform: 'TheBrokerSite', note: 'No phone in the post.', people: [{ name: 'Rob', role: '', phone: '', email: 'rob@desktopdepot.example' }] },
  sources: []
};

const fill = d => {
  if (d.range) return fillTotals(d);
  const rows = d.items.filter(r => !r.skip);
  for (const k of ['sellsFor', 'fastSale', 'offerUpTo']) if (d[k] == null) d[k] = Math.round(rows.reduce((a, r) => a + r[k] * r.qty, 0));
  return fillTotals(d);
};
const copy = (d, letter, files) => fill({ ...structuredClone(d), letter, files });

// A mixed pallet: a list and photos, with one item whose specs aren't known
const s2 = (site, title, price, kind, date, q, why, used = true) => src(site, title, price, kind, date, q, why, used);
const PALLET = {
  name: 'Pallet from Peabody', sub: 'Facebook Marketplace · 156 units, 5 kinds · list and 2 photos', files: [1, 2, 3], qty: 156,
  theirPrice: 21000, theirPriceNote: '', priceKind: 'price', sellsFor: null, fastSale: null, offerUpTo: null, offerNote: 'for everything',
  level: 'skip', title: 'Not at $21,000. It’s worth about $16,700 to $17,900 to you.',
  reasons: [
    { tone: 'good', lead: 'The 90 grade A ThinkPads carry this pallet.', text: 'They sell for about $205, and most sold within 2 weeks.' },
    { tone: 'bad', lead: 'The Envys and the monitors eat the profit.', text: 'The Envys need SSDs and 2 photos show cracked hinges. The monitors sell slowly for about $55.' }
  ],
  idea: 'Ask the seller to split it. Only the 100 ThinkPads and the 6 Dysons are worth up to $13,900 to you. Open at about $13,000.', ideaSplit: true, confidence: 'medium',
  ask: 'The list doesn’t say the CPU and RAM of the Envys. A photo of one sticker is enough.',
  items: [
    item(90, 'Lenovo ThinkPad T14 Gen 2', 'i5-1145G7 · 16GB · 256GB', 'A', 205, 145, 'medium', 'Middle of 7 eBay and Swappa sales of this spec since October, $184 to $219. Back Market sells it for $259 with a warranty.', { sources: [
      s2('eBay', 'ThinkPad T14 Gen 2 i5 16GB 256GB, like new', 219, 'sold', 'Dec 11', 't14 gen 2 i5 16gb', 'Same spec, sold'),
      s2('Swappa', 'Lenovo ThinkPad T14 Gen 2, i5-1145G7, 16GB', 210, 'sold', 'Dec 9', 't14 gen 2', 'Same spec, sold'),
      s2('eBay', 'T14 Gen 2 i5 16GB 256GB SSD', 205, 'sold', 'Dec 8', 't14 gen 2 i5 256', 'Same spec, sold'),
      s2('Back Market', 'ThinkPad T14 Gen 2 i5 16GB 256GB, Good', 259, 'store', 'Dec 13', 't14 gen 2', 'Store price with warranty, a cross-check'),
      s2('Facebook Marketplace', 'ThinkPad T14 Gen 2, Lynn', 190, 'asking', 'Dec 12', 't14 gen 2', 'Asking only'),
      s2('eBay', 'T14 Gen 2 for parts, no SSD, no battery', 85, 'sold', 'Dec 6', 't14 gen 2 parts', 'For parts', false),
      s2('Reddit', 'r/thinkpad: is $200 fair for a T14 Gen 2?', null, 'forum', 'Nov 20', 't14 gen 2 worth', 'Forum talk, not a price source', false)] }),
    { qty: 30, name: 'HP Envy x360 13', specs: 'no SSD · CPU and RAM not on the list', grade: 'B', sellsFor: null, fastSale: null, offerUpTo: null, confidence: 'low',
      how: 'The CPU and RAM change the price by about $70 each. Each configuration below has its own sales.', search: 'HP Envy x360 13', skip: false, missing: 'CPU and RAM',
      configs: [cfg('Ryzen 5 · 8GB', 230, 80), cfg('i5-1135G7 · 8GB', 245, 90), cfg('Ryzen 7 · 16GB', 280, 110), cfg('i7-1165G7 · 16GB', 300, 120)],
      range: { sellsLo: 230, sellsHi: 300, offerLo: 80, offerHi: 120 }, deep: null, sources: [
        s2('eBay', 'HP Envy x360 13 Ryzen 5 8GB 256GB', 238, 'sold', 'Dec 9', 'envy x360 13 ryzen 5', 'Ryzen 5, 8GB, sold'),
        s2('eBay', 'Envy x360 13 i7-1165G7 16GB 512GB', 305, 'sold', 'Dec 4', 'envy x360 13 i7', 'i7, 16GB, sold'),
        s2('Facebook Marketplace', 'HP Envy x360 13, like new, Salem', 450, 'asking', 'Dec 12', 'envy x360 13', 'Asking far above the sales', false)] },
    item(6, 'Dyson V11 cordless', 'no battery', 'A', 199, 70, 'medium', 'Middle of 5 sales with a battery, $180 to $229. A used battery costs about $55, so the offer leaves room for it.', { sources: [
      s2('eBay', 'Dyson V11 Torque Drive, all tools', 199, 'sold', 'Dec 5', 'dyson v11', 'Sold with battery'),
      s2('Back Market', 'Dyson V11 Animal, Good', 269, 'store', 'Dec 12', 'dyson v11', 'Store price, a cross-check')] }),
    item(10, 'Lenovo ThinkPad T14 Gen 2', 'same spec · cracked or worn', 'C', 60, 40, 'low', 'Damaged T14s mostly show up as asking prices, $50 to $95, so this is a cautious guess. Worth more as parts if screens are fine.', { sources: [
      s2('eBay', 'ThinkPad T14 Gen 2, cracked palmrest, works', 95, 'asking', 'Dec 10', 't14 gen 2 cracked', 'Asking, damaged'),
      s2('Facebook Marketplace', 'T14 Gen 2 for parts, Lynn', 50, 'asking', 'Dec 7', 't14 gen 2 parts', 'Asking, parts')] }),
    item(20, 'Dell 24" monitor P2419H', 'stands included', 'B', 55, 20, 'low', 'Two local sales at $55 and $62, the rest asking prices. They sell slowly.', { sources: [
      s2('eBay', 'Dell P2419H with stand', 62, 'sold', 'Dec 8', 'dell p2419h', 'Same model, sold'),
      s2('Facebook Marketplace', 'Dell 24" P2419H, Malden', 45, 'asking', 'Nov 30', 'dell p2419h', 'Asking, local')] })
  ],
  seller: { ...none, name: 'Seller in Peabody, MA', platform: 'Facebook Marketplace', note: 'No phone or email in what you sent. Reply where they messaged you.' },
  sources: []
};

export function demoAnswer({ text = '', files }) {
  const n = files.length;
  if (/pallet|manifest|\blot\b/i.test(text) || files.some(f => f.kind === 'sheet')) {
    const d = structuredClone(PALLET);
    if (/\bbid|auction/i.test(text)) Object.assign(d, { theirPrice: null, priceKind: 'bidding', theirPriceNote: 'Bidding' });
    else if (/no price|not (say|disclosed)|ask them/i.test(text)) Object.assign(d, { theirPrice: null, priceKind: 'not_disclosed', theirPriceNote: '' });
    const deal = copy(d, 'A', n ? [1] : []);
    if (deal.theirPrice == null) deal.title = titleOf(deal);
    return {
      reply: 'Sample answer (no OpenAI key yet).', read: n ? `I read ${n === 1 ? 'your file' : `${n} files`} and found 1 pallet with 5 kinds of items.` : '',
      deals: [deal], followups: ['Write a short offer for the ThinkPads and Dysons', 'What if the C units are only parts?'],
      searched: searched(9, [['eBay', 14], ['Facebook Marketplace', 6], ['Swappa', 4], ['Back Market', 3], ['Amazon', 3], ['Mercari', 2], ['OfferUp', 2], ['Lenovo', 2], ['Reddit', 2], ['Best Buy', 1], ['HP', 1], ['Dell', 1]]),
      took: 52, steps: steps([n ? `Reading ${n === 1 ? 'your file' : `${n} files`}` : 'Reading your message', 'Found 5 kinds of items, 156 units', 'Searched for real sales: 9 searches, 44 pages on 12 sites', 'Compared sold, store and asking prices', 'Wrote the verdict']),
      demo: true, model: 'demo'
    };
  }
  const S1 = searched(6, [['eBay', 11], ['Swappa', 4], ['Back Market', 3], ['Amazon', 3], ['Facebook Marketplace', 3], ['Reddit', 2], ['Lenovo', 2], ['Best Buy', 1]]);
  if (!n && !/\d\s*(gb|tb)\b/i.test(text)) {
    return {
      reply: 'Sample answer (no OpenAI key yet). It depends on the specs: about $330 to $720 to you. Which CPU, RAM and storage?',
      read: '', deals: [copy(X1G11, 'A', [])], followups: ['Is the i7 worth the extra?', 'What should I check before buying?'],
      searched: S1, took: 41, steps: steps(['Reading your message', 'Identified ThinkPad X1 Carbon Gen 11', 'Searched for real sales: 6 searches, 29 pages on 8 sites', 'Compared sold, store and asking prices', 'Wrote the verdict']),
      demo: true, model: 'demo'
    };
  }
  if (n >= 2) {
    const deals = [copy(MAC, 'A', [1]), copy(X1, 'B', [2]), copy(OPTI, 'C', n > 2 ? [3] : [2])];
    return {
      reply: 'Sample answer (no OpenAI key yet): the Mac Studios are the best deal. Make an offer on the ThinkPad, and skip the OptiPlex unless they split it.',
      read: `I read ${n} files and found 3 deals.`, deals, followups: ['Write one email to Bright World', 'Why skip the OptiPlex 7090s?', 'Which Mac Studios should I take?'], demo: true, model: 'demo'
    };
  }
  return {
    reply: 'Sample answer (no OpenAI key yet). With a key set, the Brain reads your photo or message and searches the web for real prices.',
    read: n ? 'I read 1 photo.' : '', deals: [copy(X1, 'A', n ? [1] : [])], followups: ['Is the 4K screen worth more?', 'Write a short offer message'],
    searched: S1, took: 38, steps: steps([n ? 'Reading your photo' : 'Reading your message', 'Identified ThinkPad X1 Carbon Gen 10', 'Searched for real sales: 6 searches, 29 pages on 8 sites', 'Compared sold, store and asking prices', 'Wrote the verdict']),
    demo: true, model: 'demo'
  };
}

// Deep check without SERPAPI_KEY: made-up listings around the item's price
export function demoListings(item) {
  const p = item.sellsFor || 200;
  const L = (site, f, kind, date, extra = '') => ({ site, title: `${item.name}${extra}`, desc: '', price: Math.round(p * f), kind, condition: 'Used', link: 'https://www.ebay.com/sch/i.html?_nkw=' + encodeURIComponent(item.search || item.name), thumb: '', when: date, soldCount: kind === 'sold' ? 1 : 0 });
  return {
    ebay: [L('eBay', 1.02, 'sold', 'Dec 12'), L('eBay', 0.97, 'sold', 'Dec 10'), L('eBay', 1.08, 'sold', 'Dec 6'), L('eBay', 0.93, 'sold', 'Dec 2'), L('eBay', 1.12, 'asking', ''), L('eBay', 0.6, 'asking', '', ', for parts')],
    ebay_de: [L('eBay', 1.05, 'asking', ''), L('eBay', 0.99, 'sold', 'Dec 8')],
    fb_ny: [L('Facebook Marketplace', 0.95, 'sold', 'Dec 11'), L('Facebook Marketplace', 1.0, 'asking', '')],
    fb_la: [L('Facebook Marketplace', 0.9, 'asking', '')],
    fb_chi: [],
    google: [L('Back Market', 1.15, 'asking', ''), L('Amazon', 1.2, 'asking', '')],
    google_de: [],
    amazon: [L('Amazon', 1.25, 'asking', '')],
    walmart: []
  };
}
