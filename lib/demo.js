// Sample answers, used only while no OPENAI_API_KEY / SERPAPI_KEY is set, so every screen can be tried first.
// Prices here are made up for the demo.
const src = (site, title, price, kind, date, q) => ({ site, title, url: `https://www.${site === 'eBay' ? 'ebay.com/sch/i.html?_nkw=' : site === 'Swappa' ? 'swappa.com/search?q=' : 'google.com/search?q='}${encodeURIComponent(q)}`, price, kind, date });
const item = (qty, name, specs, grade, sellsFor, offerUpTo, conf, how, extra = {}) => ({
  qty, name, specs, grade, sellsFor, fastSale: Math.round(sellsFor * 0.88), offerUpTo, confidence: conf, how, search: name, skip: false,
  sources: [src('eBay', name + ', used', Math.round(sellsFor * 1.03), 'sold', 'Dec 9', name), src('Swappa', name, Math.round(sellsFor * 0.96), 'sold', 'Dec 3', name)], deep: null, ...extra
});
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
  items: [item(1, 'ThinkPad X1 Carbon Gen 10 i5 16GB 256GB', 'i5-1245U · 16GB · 256GB · touch', 'A', 420, 290, 'medium', 'Middle of 3 recent sales the AI found on eBay and Swappa, with this spec.')],
  seller: { ...none, name: 'Haroon N.', platform: 'Facebook Marketplace', note: 'Private seller: message them on Facebook.' },
  sources: []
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
  const rows = d.items.filter(r => !r.skip);
  for (const k of ['sellsFor', 'fastSale', 'offerUpTo']) if (d[k] == null) d[k] = Math.round(rows.reduce((a, r) => a + r[k] * r.qty, 0));
  return d;
};
const copy = (d, letter, files) => fill({ ...structuredClone(d), letter, files });

export function demoAnswer({ files }) {
  const n = files.length;
  if (n >= 2) {
    const deals = [copy(MAC, 'A', [1]), copy(X1, 'B', [2]), copy(OPTI, 'C', n > 2 ? [3] : [2])];
    return {
      reply: 'Sample answer (no OpenAI key yet): the Mac Studios are the best deal. Make an offer on the ThinkPad, and skip the OptiPlex unless they split it.',
      read: `I read ${n} files and found 3 deals.`, deals, followups: ['Write one email to Bright World', 'Why skip the OptiPlex 7090s?', 'Which Mac Studios should I take?'], demo: true, model: 'demo'
    };
  }
  return {
    reply: 'Sample answer (no OpenAI key yet). With a key set, the Brain reads your photo or message and searches the web for real prices.',
    read: n ? 'I read 1 photo.' : '', deals: [copy(X1, 'A', n ? [1] : [])], followups: ['Is the 4K screen worth more?', 'Write a short offer message'], demo: true, model: 'demo'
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
